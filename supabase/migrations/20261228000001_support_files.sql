-- แชตกับทีมงาน: ลูกค้าและทีมงานแนบรูปหรือ PDF ได้ (1 ไฟล์ต่อข้อความ)
-- เก็บใน bucket ส่วนตัวแยก (ไม่กินโควตาที่ลูกค้าใช้ส่งสลิป) ในโฟลเดอร์ของลูกค้าเสมอ:
--   chat-...  = ลูกค้าส่ง  · ลูกค้าเปิดได้ แอดมินเปิดได้เมื่อบันทึกการเปิดแล้ว
--   staff-... = ทีมงานส่ง (รวมสลิปโอนเงินคืน) · ลูกค้าและแอดมินเปิดได้

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-files', 'chat-files', false, 2097152, array['image/jpeg', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "storage: chat files upload" on storage.objects;
create policy "storage: chat files upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-files' and (
    (not (select public.is_banned()) and public.storage_quota_ok('chat-files')
      and name ~ ('^' || (select auth.uid())::text || '/chat-[0-9]{13}-[a-z0-9]{6,12}\.(jpg|pdf)$'))
    or ((select public.is_admin()) and name ~ '^[0-9a-f-]{36}/staff-[0-9]{13}-[a-z0-9]{6,12}\.(jpg|pdf)$')));
drop policy if exists "storage: chat files read" on storage.objects;
create policy "storage: chat files read" on storage.objects for select to authenticated using (
  bucket_id = 'chat-files' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or ((select public.is_admin()) and (name ~ '^[0-9a-f-]{36}/staff-' or public.admin_file_logged(bucket_id, name)))));
drop policy if exists "storage: chat files admin delete" on storage.objects;
create policy "storage: chat files admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'chat-files' and (select public.is_admin()));

-- เพิ่ม bucket ใหม่ในฟังก์ชันเดิม · แก้จากเนื้อปัจจุบันเพื่อไม่ทับของที่ migration ก่อนหน้าเพิ่มไว้
do $$
declare r record; src text;
begin
  for r in select * from (values
    ('public.storage_quota_ok(text)', 'when ''slips'' then 100', 'when ''slips'' then 100 when ''chat-files'' then 200'),
    ('public.admin_open_file(text,text,text)', '(''id-verification'', ''slips'')', '(''id-verification'', ''slips'', ''chat-files'')')) x(f, a, b) loop
    src := pg_get_functiondef(r.f::regprocedure);
    if position('chat-files' in src) > 0 then continue; end if;
    if position(r.a in src) = 0 then raise exception '% เปลี่ยนไปแล้ว แก้ migration นี้ก่อน', r.f; end if;
    execute replace(src, r.a, r.b);
  end loop;
end $$;

alter table public.support_messages
  add column if not exists file_path text,
  add column if not exists file_purged_at timestamptz;
alter table public.support_messages drop constraint if exists support_messages_file_check;
alter table public.support_messages add constraint support_messages_file_check check (
  file_path is null or file_path ~ ('^' || user_id::text || '/' || case when from_admin then 'staff' else 'chat' end || '-[0-9]{13}-[a-z0-9]{6,12}\.(jpg|pdf)$'));
create unique index if not exists support_messages_file_path_idx on public.support_messages (file_path) where file_path is not null;

-- ไฟล์ต้องอัปโหลดแล้วจริง · ลูกค้าแนบได้ไม่เกิน 50 ไฟล์ต่อบัญชี
create or replace function public.guard_support_file()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.file_purged_at := null;
  if new.file_path is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('horpak:user:' || coalesce(auth.uid()::text, ''), 0));
  if not exists (select 1 from storage.objects where bucket_id = 'chat-files' and name = new.file_path) then
    raise exception 'ไฟล์ยังไม่ได้อัปโหลด ลองเลือกไฟล์แล้วส่งใหม่'; end if;
  if not new.from_admin and (select count(*) from public.support_messages where user_id = new.user_id and not from_admin and file_path is not null) >= 50 then
    raise exception 'แนบไฟล์ในแชตได้สูงสุด 50 ไฟล์ต่อบัญชี'; end if;
  return new;
end $$;
revoke execute on function public.guard_support_file() from public, anon, authenticated;
drop trigger if exists support_file on public.support_messages;
create trigger support_file before insert on public.support_messages for each row execute function public.guard_support_file();

-- เนื้อเดิมจาก 20261219000002 + ไฟล์แนบ (เพิ่มพารามิเตอร์ จึงต้องลบตัวเก่าก่อน)
drop function if exists public.admin_reply_support(uuid, text);
create or replace function public.admin_reply_support(p_user uuid, p_body text, p_file text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare msg text := left(trim(coalesce(p_body, '')), 2000);
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_reply_support')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if msg = '' and p_file is null then raise exception 'กรุณาพิมพ์ข้อความ'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'ไม่พบผู้ใช้'; end if;
  insert into public.support_messages (user_id, from_admin, admin_id, body, read_by_admin, file_path)
  values (p_user, true, auth.uid(), case when msg = '' then 'ส่งไฟล์แนบ' else msg end, true, p_file);
  update public.support_messages set read_by_admin = true where user_id = p_user and not from_admin;
  perform public.log_admin('support_reply', p_user::text, jsonb_build_object('length', length(msg), 'file', p_file is not null));
end $$;
revoke execute on function public.admin_reply_support(uuid, text, text) from public, anon;
grant execute on function public.admin_reply_support(uuid, text, text) to authenticated;

-- เนื้อเดิมจาก 20261224000006 + ไฟล์ในแชต: ลบเมื่อครบ 180 วัน (รอถ้าเจ้าของมีข้อพิพาทค้าง) และไม่นับเป็นไฟล์ค้าง
create or replace function public.pdpa_due_files()
returns table(bucket text, path text, ref_kind text, ref_id bigint)
language sql stable security definer set search_path = '' as $$
  select 'id-verification', v.card_path, 'card', v.id from public.verifications v
    where v.card_path is not null and v.status = 'rejected' and v.reviewed_at < now() - interval '90 days'
  union all
  select 'id-verification', v.selfie_path, 'selfie', v.id from public.verifications v
    where v.selfie_path is not null and v.status = 'rejected' and v.reviewed_at < now() - interval '90 days'
  union all
  select 'id-verification', v.doc_path, 'doc', v.id from public.verifications v
    where v.doc_path is not null and v.status = 'rejected' and v.reviewed_at < now() - interval '90 days'
  union all
  select 'slips', p.slip_path, 'slip', p.id from public.payments p
    where p.slip_purged_at is null and p.status <> 'pending' and p.reviewed_at < now() - interval '180 days'
      and not exists (select 1 from public.disputes d where d.payment_id = p.id and d.status in ('open', 'investigating'))
  union all
  select 'chat-files', m.file_path, 'chat', m.id from public.support_messages m
    where m.file_path is not null and m.created_at < now() - interval '180 days'
      and not exists (select 1 from public.disputes d where d.opened_by = m.user_id and d.status in ('open', 'investigating'))
  union all
  select o.bucket_id, o.name, 'orphan', null::bigint from storage.objects o
    where o.bucket_id in ('id-verification', 'slips', 'chat-files') and o.created_at < now() - interval '7 days'
      and o.name not in (
        select p.slip_path from public.payments p
        union all select m.file_path from public.support_messages m where m.file_path is not null
        union all select v.card_path from public.verifications v where v.card_path is not null
        union all select v.selfie_path from public.verifications v where v.selfie_path is not null
        union all select v.doc_path from public.verifications v where v.doc_path is not null);
$$;

create or replace function public.pdpa_mark_purged(p_items jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare it jsonb; nc int := 0; ns int := 0; nd int := 0; np int := 0; no int := 0; nm int := 0; nh int := 0;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if it ->> 'ref_kind' = 'card' then update public.verifications set card_path = null where id = (it ->> 'ref_id')::bigint; nc := nc + 1;
    elsif it ->> 'ref_kind' = 'selfie' then update public.verifications set selfie_path = null where id = (it ->> 'ref_id')::bigint; ns := ns + 1;
    elsif it ->> 'ref_kind' = 'doc' then update public.verifications set doc_path = null where id = (it ->> 'ref_id')::bigint; nd := nd + 1;
    elsif it ->> 'ref_kind' = 'slip' then update public.payments set slip_purged_at = now(), slip_check = null where id = (it ->> 'ref_id')::bigint; np := np + 1;
    elsif it ->> 'ref_kind' = 'chat' then update public.support_messages set file_path = null, file_purged_at = now() where id = (it ->> 'ref_id')::bigint; nh := nh + 1;
    elsif it ->> 'ref_kind' = 'orphan' then no := no + 1;
    end if;
  end loop;
  update public.slip_checks set message = null where message is not null and created_at < now() - interval '90 days';
  get diagnostics nm = row_count;
  insert into public.admin_log (actor_id, action, target, detail)
  values (null, 'pdpa_purge', 'storage', jsonb_build_object('cards', nc, 'selfies', ns, 'docs', nd, 'slips', np, 'orphans', no, 'chat_files', nh, 'slip_check_messages', nm));
end $$;
revoke execute on function public.pdpa_due_files(), public.pdpa_mark_purged(jsonb) from public, anon, authenticated;
grant execute on function public.pdpa_due_files(), public.pdpa_mark_purged(jsonb) to service_role;

-- ไฟล์ข้อมูลส่วนบุคคลที่แอดมินส่งออก: เพิ่มชื่อไฟล์ไฟล์ในแชต · แก้จากเนื้อปัจจุบันเพื่อไม่ทับของที่ migration ก่อนหน้าเพิ่มไว้
do $$
declare src text := pg_get_functiondef('public.admin_export_user(uuid)'::regprocedure);
  old text := '''body'', m.body, ''created_at'''; new text := '''body'', m.body, ''file_path'', m.file_path, ''created_at''';
begin
  if position(new in src) > 0 then return; end if;
  if position(old in src) = 0 then raise exception 'admin_export_user เปลี่ยนไปแล้ว แก้ migration นี้ก่อน'; end if;
  execute replace(src, old, new);
end $$;
