-- =====================================================================
-- 1) รายงานประกาศ  2) ข้อพิพาทและคืนเงิน  3) PDPA: บันทึกการเปิดไฟล์ ลบไฟล์ตามกำหนด ส่งออก/ลบข้อมูลผู้ใช้
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) รายงานประกาศ: ผู้ใช้ที่ล็อกอินกดรายงานได้ เรื่องเข้าคิวให้แอดมินตรวจ
-- ---------------------------------------------------------------------
create table public.post_reports (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  reporter_id uuid references public.profiles (id) on delete set null,
  reason text not null check (reason in ('fake', 'scam', 'wrong_info', 'contact_in_post', 'unavailable', 'other')),
  detail text check (detail is null or length(detail) <= 1000),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  admin_note text check (admin_note is null or length(admin_note) <= 500),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index post_reports_one_open on public.post_reports (post_id, reporter_id) where status = 'open';
create index on public.post_reports (status, created_at);
alter table public.post_reports enable row level security;
create policy "reports: own or admin read" on public.post_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));

create or replace function public.report_post(p_post_id bigint, p_reason text, p_detail text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.posts;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อนรายงาน'; end if;
  select * into p from public.posts where id = p_post_id;
  if not found or p.status = 'closed' then raise exception 'ไม่พบประกาศนี้'; end if;
  if p.owner_id = uid then raise exception 'รายงานประกาศของตัวเองไม่ได้'; end if;
  if p_reason not in ('fake', 'scam', 'wrong_info', 'contact_in_post', 'unavailable', 'other') then raise exception 'เลือกเหตุผลก่อน'; end if;
  if p_reason = 'other' and coalesce(trim(p_detail), '') = '' then raise exception 'เลือก "อื่นๆ" ต้องเขียนรายละเอียดด้วย'; end if;
  if (select count(*) from public.post_reports where reporter_id = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'วันนี้รายงานครบ 10 ครั้งแล้ว ลองใหม่พรุ่งนี้'; end if;
  if exists (select 1 from public.post_reports where post_id = p_post_id and reporter_id = uid and status = 'open') then
    raise exception 'คุณรายงานประกาศนี้ไว้แล้ว ทีมงานกำลังตรวจ'; end if;
  insert into public.post_reports (post_id, reporter_id, reason, detail) values (p_post_id, uid, p_reason, nullif(left(trim(p_detail), 1000), ''));
end $$;

-- แอดมินปิดเรื่อง: ซ่อนประกาศ (และปิดทุกรายงานของประกาศนั้น) หรือยกเลิกรายงาน
create or replace function public.admin_resolve_reports(p_post_id bigint, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_action not in ('hide', 'dismiss') then raise exception 'คำสั่งไม่ถูกต้อง'; end if;
  if p_action = 'hide' then
    if coalesce(trim(p_note), '') = '' then raise exception 'ใส่เหตุผลที่ซ่อน (เจ้าของประกาศจะเห็น)'; end if;
    perform public.admin_hide_post(p_post_id, trim(p_note));
  end if;
  update public.post_reports set status = case when p_action = 'hide' then 'actioned' else 'dismissed' end,
    admin_note = nullif(left(trim(p_note), 500), ''), reviewed_by = auth.uid(), reviewed_at = now()
  where post_id = p_post_id and status = 'open';
  get diagnostics n = row_count;
  perform public.log_admin(case when p_action = 'hide' then 'report_actioned' else 'report_dismissed' end, p_post_id::text,
    jsonb_build_object('reports', n, 'note', p_note));
end $$;

-- ---------------------------------------------------------------------
-- 2) ข้อพิพาทและคืนเงิน: ผู้จ่ายเปิดเรื่องจากการชำระที่อนุมัติแล้ว · แอดมินตัดสิน
--    แอดมินโอนคืนเองผ่านธนาคาร แล้วบันทึกยอดและเลขอ้างอิงไว้ที่นี่
-- ---------------------------------------------------------------------
alter table public.payments add column if not exists refunded_amount int not null default 0 check (refunded_amount >= 0);
alter table public.payments add column if not exists refunded_at timestamptz;
alter table public.payments add column if not exists slip_purged_at timestamptz;
alter table public.payments add constraint payments_refund_le_amount check (refunded_amount <= amount);
-- ลบบัญชีผู้ใช้แล้วยังเก็บรายการเงินไว้ทำบัญชี (ไม่มีข้อมูลระบุตัวตน)
alter table public.payments alter column payer_id drop not null;
alter table public.payments drop constraint if exists payments_payer_id_fkey;
alter table public.payments add constraint payments_payer_id_fkey foreign key (payer_id) references public.profiles (id) on delete set null;

create table public.disputes (
  id bigint generated always as identity primary key,
  payment_id bigint references public.payments (id) on delete set null,
  opened_by uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('refund', 'no_contact', 'scam', 'wrong_info', 'other')),
  detail text not null check (length(detail) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'investigating', 'refunded', 'closed')),
  admin_note text check (admin_note is null or length(admin_note) <= 1000),
  refund_amount int check (refund_amount is null or refund_amount > 0),
  refund_ref text check (refund_ref is null or length(refund_ref) <= 100),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index disputes_one_active on public.disputes (payment_id) where status in ('open', 'investigating');
create index on public.disputes (status, created_at);
alter table public.disputes enable row level security;
create policy "disputes: own or admin read" on public.disputes for select to authenticated
  using (opened_by = (select auth.uid()) or (select public.is_admin()));

create or replace function public.open_dispute(p_payment_id bigint, p_kind text, p_detail text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); pay public.payments; did bigint;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อน'; end if;
  select * into pay from public.payments where id = p_payment_id and payer_id = uid;
  if not found then raise exception 'ไม่พบรายการชำระนี้ในบัญชีของคุณ'; end if;
  if pay.status <> 'approved' then raise exception 'แจ้งได้เฉพาะรายการที่ชำระสำเร็จแล้ว'; end if;
  if pay.reviewed_at < now() - interval '60 days' then raise exception 'แจ้งได้ภายใน 60 วันหลังชำระ เกินแล้วติดต่อทีมงานทางข้อความ'; end if;
  if p_kind not in ('refund', 'no_contact', 'scam', 'wrong_info', 'other') then raise exception 'เลือกหัวข้อก่อน'; end if;
  if coalesce(trim(p_detail), '') = '' then raise exception 'เล่ารายละเอียดให้ทีมงานฟังก่อน'; end if;
  if exists (select 1 from public.disputes where payment_id = p_payment_id and status in ('open', 'investigating')) then
    raise exception 'รายการนี้มีเรื่องที่ทีมงานกำลังดูอยู่แล้ว'; end if;
  if (select count(*) from public.disputes where opened_by = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'วันนี้แจ้งเรื่องครบ 5 ครั้งแล้ว'; end if;
  insert into public.disputes (payment_id, opened_by, kind, detail) values (p_payment_id, uid, p_kind, left(trim(p_detail), 2000))
  returning id into did;
  return did;
end $$;

-- แอดมินอัปเดตเรื่อง · สถานะเปลี่ยนแล้วแจ้งผู้ใช้ทางข้อความช่วยเหลืออัตโนมัติ
create or replace function public.admin_update_dispute(p_id bigint, p_status text, p_note text, p_refund_amount int default null, p_refund_ref text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.disputes; pay public.payments; msg text;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select * into d from public.disputes where id = p_id for update;
  if not found then raise exception 'ไม่พบเรื่องนี้'; end if;
  if d.status in ('refunded', 'closed') then raise exception 'เรื่องนี้ปิดไปแล้ว'; end if;
  if p_status not in ('investigating', 'refunded', 'closed') then raise exception 'สถานะไม่ถูกต้อง'; end if;
  if p_status = 'closed' and coalesce(trim(p_note), '') = '' then raise exception 'ใส่เหตุผลที่ปิดเรื่อง (ผู้ใช้จะเห็น)'; end if;

  if p_status = 'refunded' then
    select * into pay from public.payments where id = d.payment_id for update;
    if not found then raise exception 'ไม่พบรายการชำระของเรื่องนี้'; end if;
    if coalesce(p_refund_amount, 0) <= 0 then raise exception 'ใส่ยอดที่คืน'; end if;
    if pay.refunded_amount + p_refund_amount > pay.amount then
      raise exception 'ยอดคืนรวมเกินยอดที่จ่าย (จ่าย % บาท คืนไปแล้ว % บาท)', pay.amount, pay.refunded_amount; end if;
    if coalesce(trim(p_refund_ref), '') = '' then raise exception 'ใส่เลขอ้างอิงการโอนคืน'; end if;
    update public.payments set refunded_amount = refunded_amount + p_refund_amount, refunded_at = now() where id = pay.id;
  end if;

  update public.disputes set status = p_status, admin_note = nullif(left(trim(p_note), 1000), ''),
    refund_amount = case when p_status = 'refunded' then p_refund_amount else refund_amount end,
    refund_ref = case when p_status = 'refunded' then left(trim(p_refund_ref), 100) else refund_ref end,
    resolved_by = case when p_status in ('refunded', 'closed') then auth.uid() end,
    resolved_at = case when p_status in ('refunded', 'closed') then now() end
  where id = p_id;

  msg := case p_status
    when 'investigating' then 'ทีมงานรับเรื่องที่คุณแจ้ง (เรื่องที่ ' || p_id || ') แล้ว กำลังตรวจสอบ'
    when 'refunded' then 'ทีมงานโอนเงินคืนให้แล้ว ' || p_refund_amount || ' บาท (เรื่องที่ ' || p_id || ', เลขอ้างอิง ' || trim(p_refund_ref) || ')'
    else 'ทีมงานปิดเรื่องที่ ' || p_id || ' แล้ว'
  end || coalesce(E'\n' || nullif(trim(p_note), ''), '');
  if d.opened_by is not null then
    insert into public.support_messages (user_id, from_admin, admin_id, body, read_by_admin) values (d.opened_by, true, auth.uid(), left(msg, 2000), true);
  end if;
  perform public.log_admin('dispute_' || p_status, p_id::text,
    jsonb_build_object('payment_id', d.payment_id, 'note', p_note, 'refund_amount', p_refund_amount, 'refund_ref', p_refund_ref));
end $$;

-- ---------------------------------------------------------------------
-- 3) PDPA
-- 3.1 บันทึกทุกครั้งที่แอดมินเปิดดูรูปบัตร/เอกสาร/สลิป
--     แอดมินสร้างลิงก์เปิดไฟล์ได้ก็ต่อเมื่อบันทึกการเปิดไว้ภายใน 5 นาที (บังคับที่ storage policy)
-- ---------------------------------------------------------------------
create table public.file_access_log (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles (id) on delete set null,
  bucket text not null,
  path text not null,
  owner_id uuid,
  purpose text not null check (length(purpose) between 1 and 200),
  at timestamptz not null default now()
);
create index on public.file_access_log (admin_id, path, at);
create index on public.file_access_log (at);
alter table public.file_access_log enable row level security;
create policy "file log: admin read" on public.file_access_log for select to authenticated using ((select public.is_admin()));

create or replace function public.admin_open_file(p_bucket text, p_path text, p_purpose text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_bucket not in ('id-verification', 'slips') then raise exception 'ที่เก็บไฟล์ไม่ถูกต้อง'; end if;
  if p_path is null or p_path ~ '\.\.' then raise exception 'ไฟล์ไม่ถูกต้อง'; end if;
  insert into public.file_access_log (admin_id, bucket, path, owner_id, purpose)
  values (auth.uid(), p_bucket, p_path,
    case when split_part(p_path, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p_path, '/', 1)::uuid end, left(coalesce(nullif(trim(p_purpose), ''), 'เปิดดู'), 200));
end $$;

create or replace function public.admin_file_logged(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.file_access_log
    where admin_id = (select auth.uid()) and bucket = p_bucket and path = p_path and at > now() - interval '5 minutes');
$$;

drop policy "storage: private read own or admin" on storage.objects;
create policy "storage: private read own or admin" on storage.objects for select to authenticated
  using (bucket_id in ('id-verification', 'slips')
    and ((storage.foldername(name))[1] = (select auth.uid())::text
         or ((select public.is_admin()) and public.admin_file_logged(bucket_id, name))));

-- ---------------------------------------------------------------------
-- 3.2 ลบไฟล์ส่วนบุคคลตามกำหนด (ระบบรันทุกวันผ่าน Edge Function "pdpa")
--     รูปคู่บัตร: ลบตอนตรวจเสร็จ (ตัวนี้เก็บกวาดที่หลุดค้างหลัง 1 วัน)
--     เอกสารแนบ (หลักฐานเจ้าของหอ / สัญญาเช่า): 30 วันหลังตรวจ
--     สลิป: 180 วันหลังตรวจ (เก็บไว้ใช้ตอนมีข้อพิพาท) · ถ้ามีข้อพิพาทค้างอยู่จะยังไม่ลบ
-- ---------------------------------------------------------------------
create or replace function public.pdpa_due_files()
returns table (bucket text, path text, ref_kind text, ref_id bigint)
language sql stable security definer set search_path = '' as $$
  select 'id-verification', v.selfie_path, 'selfie', v.id from public.verifications v
    where v.selfie_path is not null and v.status <> 'pending' and v.reviewed_at < now() - interval '1 day'
  union all
  select 'id-verification', v.doc_path, 'doc', v.id from public.verifications v
    where v.doc_path is not null and v.status <> 'pending' and v.reviewed_at < now() - interval '30 days'
  union all
  select 'slips', p.slip_path, 'slip', p.id from public.payments p
    where p.slip_purged_at is null and p.status <> 'pending' and p.reviewed_at < now() - interval '180 days'
      and not exists (select 1 from public.disputes d where d.payment_id = p.id and d.status in ('open', 'investigating'));
$$;

create or replace function public.pdpa_mark_purged(p_items jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare it jsonb; ns int := 0; nd int := 0; np int := 0;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if it ->> 'ref_kind' = 'selfie' then update public.verifications set selfie_path = null where id = (it ->> 'ref_id')::bigint; ns := ns + 1;
    elsif it ->> 'ref_kind' = 'doc' then update public.verifications set doc_path = null where id = (it ->> 'ref_id')::bigint; nd := nd + 1;
    elsif it ->> 'ref_kind' = 'slip' then update public.payments set slip_purged_at = now() where id = (it ->> 'ref_id')::bigint; np := np + 1;
    end if;
  end loop;
  insert into public.admin_log (actor_id, action, target, detail)
  values (null, 'pdpa_purge', 'storage', jsonb_build_object('selfies', ns, 'docs', nd, 'slips', np));
end $$;

-- รหัสที่ตัวตั้งเวลาใช้เรียก Edge Function (เก็บใน vault, ไม่อยู่ในโค้ด)
create or replace function public.pdpa_cron_key_ok(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_key, '') <> '' and p_key = (select decrypted_secret from vault.decrypted_secrets where name = 'pdpa_cron_key' limit 1);
$$;

-- ---------------------------------------------------------------------
-- 3.3 ส่งออก / ลบข้อมูลผู้ใช้ตามคำขอของเจ้าของข้อมูล
-- ---------------------------------------------------------------------
create or replace function public.admin_export_user(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'ไม่พบผู้ใช้นี้'; end if;
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at)
                from auth.users u where u.id = p_user),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = p_user),
    'verifications', (select coalesce(jsonb_agg(to_jsonb(v) - 'code' order by v.submitted_at), '[]') from public.verifications v where v.user_id = p_user),
    'posts', (select coalesce(jsonb_agg(to_jsonb(po) || jsonb_build_object(
                'rooms', (select coalesce(jsonb_agg(to_jsonb(ro)), '[]') from public.rooms ro where ro.post_id = po.id),
                'photos', (select coalesce(jsonb_agg(ph.path), '[]') from public.post_photos ph where ph.post_id = po.id))
              order by po.created_at), '[]') from public.posts po where po.owner_id = p_user),
    'requests_made', (select coalesce(jsonb_agg(to_jsonb(rq) order by rq.created_at), '[]') from public.requests rq where rq.student_id = p_user),
    'payments', (select coalesce(jsonb_agg(to_jsonb(pa) order by pa.created_at), '[]') from public.payments pa where pa.payer_id = p_user),
    'reviews', (select coalesce(jsonb_agg(to_jsonb(rv) order by rv.created_at), '[]') from public.reviews rv where rv.author_id = p_user),
    'support_messages', (select coalesce(jsonb_agg(jsonb_build_object('from_admin', m.from_admin, 'body', m.body, 'created_at', m.created_at) order by m.created_at), '[]')
                         from public.support_messages m where m.user_id = p_user),
    'disputes', (select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at), '[]') from public.disputes d where d.opened_by = p_user),
    'reports_made', (select coalesce(jsonb_agg(to_jsonb(pr) order by pr.created_at), '[]') from public.post_reports pr where pr.reporter_id = p_user)
  ) into r;
  perform public.log_admin('pdpa_export', p_user::text, '{}'::jsonb);
  return r;
end $$;

-- ส่วนฐานข้อมูลของการลบผู้ใช้: เรียกจาก Edge Function "pdpa" (ด้วยสิทธิ์ระบบ) หลังลบไฟล์แล้ว
-- รายการเงินยังเก็บไว้ทำบัญชีแต่ตัดความเชื่อมโยงกับตัวบุคคล · บัญชี auth ถูกลบต่อท้ายใน Edge Function
create or replace function public.pdpa_delete_user_db(p_user uuid, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if exists (select 1 from public.profiles where id = p_user and role = 'admin') then raise exception 'ลบบัญชีแอดมินไม่ได้ ถอดสิทธิ์แอดมินก่อน'; end if;
  select jsonb_build_object(
    'posts', (select count(*) from public.posts where owner_id = p_user),
    'requests', (select count(*) from public.requests where student_id = p_user),
    'payments_kept_anonymous', (select count(*) from public.payments where payer_id = p_user)) into r;
  update public.payments set payer_id = null, slip_purged_at = coalesce(slip_purged_at, now()) where payer_id = p_user;
  insert into public.admin_log (actor_id, action, target, detail) values (p_actor, 'pdpa_delete', p_user::text, r);
  return r;
end $$;

-- คอลัมน์ที่ชี้ไปยังแอดมินผู้ทำรายการ: ถ้าบัญชีนั้นถูกลบภายหลัง ให้เหลือว่าง ไม่ขวางการลบ
alter table public.verifications drop constraint verifications_reviewed_by_fkey,
  add constraint verifications_reviewed_by_fkey foreign key (reviewed_by) references public.profiles (id) on delete set null;
alter table public.payments drop constraint payments_reviewed_by_fkey,
  add constraint payments_reviewed_by_fkey foreign key (reviewed_by) references public.profiles (id) on delete set null;
alter table public.admin_log drop constraint admin_log_actor_id_fkey,
  add constraint admin_log_actor_id_fkey foreign key (actor_id) references public.profiles (id) on delete set null;
alter table public.support_messages drop constraint support_messages_admin_id_fkey,
  add constraint support_messages_admin_id_fkey foreign key (admin_id) references public.profiles (id) on delete set null;
alter table public.profiles drop constraint profiles_banned_by_fkey,
  add constraint profiles_banned_by_fkey foreign key (banned_by) references public.profiles (id) on delete set null;

-- ---------------------------------------------------------------------
-- สิทธิ์เรียกฟังก์ชัน
-- ---------------------------------------------------------------------
revoke execute on function public.report_post(bigint, text, text) from public, anon;
grant execute on function public.report_post(bigint, text, text) to authenticated;
revoke execute on function public.admin_resolve_reports(bigint, text, text) from public, anon;
grant execute on function public.admin_resolve_reports(bigint, text, text) to authenticated;
revoke execute on function public.open_dispute(bigint, text, text) from public, anon;
grant execute on function public.open_dispute(bigint, text, text) to authenticated;
revoke execute on function public.admin_update_dispute(bigint, text, text, int, text) from public, anon;
grant execute on function public.admin_update_dispute(bigint, text, text, int, text) to authenticated;
revoke execute on function public.admin_open_file(text, text, text) from public, anon;
grant execute on function public.admin_open_file(text, text, text) to authenticated;
revoke execute on function public.admin_file_logged(text, text) from public, anon;
grant execute on function public.admin_file_logged(text, text) to authenticated;
revoke execute on function public.admin_export_user(uuid) from public, anon;
grant execute on function public.admin_export_user(uuid) to authenticated;
-- ใช้ได้เฉพาะระบบ (Edge Function ที่ใช้ service role)
revoke execute on function public.pdpa_due_files() from public, anon, authenticated;
revoke execute on function public.pdpa_mark_purged(jsonb) from public, anon, authenticated;
revoke execute on function public.pdpa_cron_key_ok(text) from public, anon, authenticated;
revoke execute on function public.pdpa_delete_user_db(uuid, uuid) from public, anon, authenticated;
grant execute on function public.pdpa_due_files() to service_role;
grant execute on function public.pdpa_mark_purged(jsonb) to service_role;
grant execute on function public.pdpa_cron_key_ok(text) to service_role;
grant execute on function public.pdpa_delete_user_db(uuid, uuid) to service_role;
