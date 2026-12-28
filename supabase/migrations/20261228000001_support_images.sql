-- แชตกับทีมงาน: ลูกค้าแนบรูปได้ (1 รูปต่อข้อความ)
-- เก็บใน bucket ส่วนตัว slips (ชื่อไฟล์ chat-...) จึงใช้สิทธิ์เดิม: เปิดได้แค่เจ้าของไฟล์ กับแอดมินที่บันทึกการเปิดแล้ว

alter table public.support_messages
  add column if not exists image_path text,
  add column if not exists image_purged_at timestamptz;
alter table public.support_messages drop constraint if exists support_messages_image_check;
alter table public.support_messages add constraint support_messages_image_check check (
  image_path is null or (not from_admin and image_path ~ ('^' || user_id::text || '/chat-[0-9]{13}-[a-z0-9]{6,12}\.jpg$')));
create unique index if not exists support_messages_image_path_idx on public.support_messages (image_path) where image_path is not null;

-- รูปต้องอัปโหลดแล้วจริง · เก็บได้ไม่เกิน 50 รูปต่อบัญชี (ไม่ให้กินโควตาที่ใช้ส่งสลิป)
create or replace function public.guard_support_image()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.image_purged_at := null;
  if new.image_path is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('horpak:user:' || coalesce(auth.uid()::text, ''), 0));
  if not exists (select 1 from storage.objects where bucket_id = 'slips' and name = new.image_path) then
    raise exception 'รูปยังไม่ได้อัปโหลด ลองเลือกรูปแล้วส่งใหม่'; end if;
  if (select count(*) from public.support_messages where user_id = new.user_id and image_path is not null) >= 50 then
    raise exception 'แนบรูปในแชตได้สูงสุด 50 รูปต่อบัญชี'; end if;
  return new;
end $$;
revoke execute on function public.guard_support_image() from public, anon, authenticated;
drop trigger if exists support_image on public.support_messages;
create trigger support_image before insert on public.support_messages for each row execute function public.guard_support_image();

-- เนื้อเดิมจาก 20261224000006 + รูปในแชต: ลบเมื่อครบ 180 วัน (รอถ้าเจ้าของมีข้อพิพาทค้าง) และไม่นับเป็นไฟล์ค้าง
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
  select 'slips', m.image_path, 'chat', m.id from public.support_messages m
    where m.image_path is not null and m.created_at < now() - interval '180 days'
      and not exists (select 1 from public.disputes d where d.opened_by = m.user_id and d.status in ('open', 'investigating'))
  union all
  select o.bucket_id, o.name, 'orphan', null::bigint from storage.objects o
    where o.bucket_id in ('id-verification', 'slips') and o.created_at < now() - interval '7 days'
      and o.name not in (
        select p.slip_path from public.payments p
        union all select m.image_path from public.support_messages m where m.image_path is not null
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
    elsif it ->> 'ref_kind' = 'chat' then update public.support_messages set image_path = null, image_purged_at = now() where id = (it ->> 'ref_id')::bigint; nh := nh + 1;
    elsif it ->> 'ref_kind' = 'orphan' then no := no + 1;
    end if;
  end loop;
  update public.slip_checks set message = null where message is not null and created_at < now() - interval '90 days';
  get diagnostics nm = row_count;
  insert into public.admin_log (actor_id, action, target, detail)
  values (null, 'pdpa_purge', 'storage', jsonb_build_object('cards', nc, 'selfies', ns, 'docs', nd, 'slips', np, 'orphans', no, 'chat_images', nh, 'slip_check_messages', nm));
end $$;
revoke execute on function public.pdpa_due_files(), public.pdpa_mark_purged(jsonb) from public, anon, authenticated;
grant execute on function public.pdpa_due_files(), public.pdpa_mark_purged(jsonb) to service_role;

-- ไฟล์ข้อมูลส่วนบุคคลที่แอดมินส่งออก: เพิ่มชื่อไฟล์รูปในแชต · แก้จากเนื้อปัจจุบันเพื่อไม่ทับของที่ migration ก่อนหน้าเพิ่มไว้
do $$
declare src text := pg_get_functiondef('public.admin_export_user(uuid)'::regprocedure);
  old text := '''body'', m.body, ''created_at'''; new text := '''body'', m.body, ''image_path'', m.image_path, ''created_at''';
begin
  if position(new in src) > 0 then return; end if;
  if position(old in src) = 0 then raise exception 'admin_export_user เปลี่ยนไปแล้ว แก้ migration นี้ก่อน'; end if;
  execute replace(src, old, new);
end $$;
