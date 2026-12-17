-- =====================================================================
-- รายงานสแปม: เหตุผล "spam" ในรายงานประกาศ + รายงานรีวิว + แจ้งเตือนแอดมิน
--   * รายงานรีวิวแยกตาราง review_reports (ไม่ขยาย post_reports) เพราะ post_reports ผูก post_id not null,
--     คิวแอดมินจัดกลุ่มตามประกาศ และ admin_resolve_reports('hide') ซ่อนทั้งประกาศ
--     ถ้ารวมกัน รายงานรีวิวจะไปโผล่ในคิวประกาศและกดซ่อนผิดตัวได้
--   * ไม่มีการซ่อนอัตโนมัติ: แอดมินตัดสินเองทุกเรื่อง (กันคนรุมรายงานกลั่นแกล้ง)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) รายงานประกาศ: เพิ่มเหตุผล spam (ชื่อ constraint เดิมที่ Postgres ตั้งให้: post_reports_reason_check)
-- ---------------------------------------------------------------------
alter table public.post_reports drop constraint if exists post_reports_reason_check;
alter table public.post_reports add constraint post_reports_reason_check
  check (reason in ('fake', 'scam', 'wrong_info', 'contact_in_post', 'unavailable', 'spam', 'other'));

-- เหมือนเดิมทุกอย่าง เพิ่มเหตุผล spam
create or replace function public.report_post(p_post_id bigint, p_reason text, p_detail text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.posts;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อนรายงาน'; end if;
  select * into p from public.posts where id = p_post_id;
  if not found or p.status = 'closed' then raise exception 'ไม่พบประกาศนี้'; end if;
  if p.owner_id = uid then raise exception 'รายงานประกาศของตัวเองไม่ได้'; end if;
  if p_reason is null or p_reason not in ('fake', 'scam', 'wrong_info', 'contact_in_post', 'unavailable', 'spam', 'other') then raise exception 'เลือกเหตุผลก่อน'; end if;
  if p_reason = 'other' and coalesce(trim(p_detail), '') = '' then raise exception 'เลือก "อื่นๆ" ต้องเขียนรายละเอียดด้วย'; end if;
  if (select count(*) from public.post_reports where reporter_id = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'วันนี้รายงานครบ 10 ครั้งแล้ว ลองใหม่พรุ่งนี้'; end if;
  if exists (select 1 from public.post_reports where post_id = p_post_id and reporter_id = uid and status = 'open') then
    raise exception 'คุณรายงานประกาศนี้ไว้แล้ว ทีมงานกำลังตรวจ'; end if;
  insert into public.post_reports (post_id, reporter_id, reason, detail) values (p_post_id, uid, p_reason, nullif(left(trim(p_detail), 1000), ''));
end $$;
revoke execute on function public.report_post(bigint, text, text) from public, anon;
grant execute on function public.report_post(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2) รายงานรีวิว
-- ---------------------------------------------------------------------
create table if not exists public.review_reports (
  id bigint generated always as identity primary key,
  review_id bigint not null references public.reviews (id) on delete cascade,
  reporter_id uuid default auth.uid() references public.profiles (id) on delete set null,
  reason text not null check (reason in ('spam', 'contact_in_review', 'abusive', 'fake', 'privacy', 'other')),
  detail text check (detail is null or length(detail) <= 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  admin_note text check (admin_note is null or length(admin_note) <= 500),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (review_id, reporter_id)
);
create index if not exists review_reports_status_idx on public.review_reports (status, created_at);
create index if not exists review_reports_reporter_idx on public.review_reports (reporter_id, created_at);
alter table public.review_reports enable row level security;

-- ผู้ใช้แทรกรายงานได้ทาง report_review() เท่านั้น (แบบเดียวกับ post_reports ที่ไม่มี policy insert)
-- Supabase ให้สิทธิ์ ALL บนตารางใน public กับ anon/authenticated ผ่าน default privileges
-- จึงต้อง revoke ทั้งหมดก่อน แล้วให้สิทธิ์เท่าที่ใช้จริง: อ่าน (RLS กรอง) + แอดมินแก้ช่องผลตรวจ
drop policy if exists "review_reports: own insert" on public.review_reports;
drop policy if exists "review_reports: own or admin read" on public.review_reports;
drop policy if exists "review_reports: admin update" on public.review_reports;
create policy "review_reports: own or admin read" on public.review_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));
create policy "review_reports: admin update" on public.review_reports for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
revoke all on public.review_reports from public, anon, authenticated;
grant select on public.review_reports to authenticated;
grant update (status, admin_note, reviewed_by, reviewed_at) on public.review_reports to authenticated;

-- ตรวจก่อนบันทึก (ป้องกันซ้ำชั้นที่สอง เผื่อมีทางแทรกอื่นในอนาคต):
--   บังคับค่าที่ผู้ใช้ห้ามกำหนดเองก่อนนับลิมิต (created_at ย้อนหลังจะหลบลิมิตวันละ 10 ได้)
--   รีวิวต้องมีอยู่และยังไม่ถูกซ่อน, ห้ามรายงานรีวิวตัวเอง, บัญชีถูกระงับรายงานไม่ได้, วันละไม่เกิน 10, "อื่นๆ" ต้องมีรายละเอียด
create or replace function public.guard_review_report()
returns trigger language plpgsql security definer set search_path = '' as $$
declare rv public.reviews;
begin
  new.created_at := now();
  new.status := 'open';
  new.admin_note := null; new.reviewed_by := null; new.reviewed_at := null;
  if auth.uid() is not null then new.reporter_id := auth.uid(); end if;   -- ผู้ใช้ที่ล็อกอินรายงานในนามคนอื่นไม่ได้
  if new.reporter_id is null then raise exception 'กรุณาเข้าสู่ระบบก่อนรายงาน'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้'; end if;
  select * into rv from public.reviews where id = new.review_id;
  if not found or rv.hidden then raise exception 'ไม่พบรีวิวนี้'; end if;
  if rv.author_id = new.reporter_id then raise exception 'รายงานรีวิวของตัวเองไม่ได้'; end if;
  if new.reason = 'other' and coalesce(trim(new.detail), '') = '' then raise exception 'เลือก "อื่นๆ" ต้องเขียนรายละเอียดด้วย'; end if;
  new.detail := nullif(left(trim(new.detail), 500), '');
  if (select count(*) from public.review_reports where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'วันนี้รายงานครบ 10 ครั้งแล้ว ลองใหม่พรุ่งนี้'; end if;
  if exists (select 1 from public.review_reports where review_id = new.review_id and reporter_id = new.reporter_id) then
    raise exception 'คุณรายงานรีวิวนี้ไว้แล้ว'; end if;
  return new;
end $$;
revoke execute on function public.guard_review_report() from public, anon, authenticated;
drop trigger if exists review_reports_guard on public.review_reports;
create trigger review_reports_guard before insert on public.review_reports
  for each row execute function public.guard_review_report();

-- ทางเรียกสำหรับหน้าเว็บ (แบบเดียวกับ report_post)
create or replace function public.report_review(p_review_id bigint, p_reason text, p_detail text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อนรายงาน'; end if;
  if p_reason is null or p_reason not in ('spam', 'contact_in_review', 'abusive', 'fake', 'privacy', 'other') then raise exception 'เลือกเหตุผลก่อน'; end if;
  insert into public.review_reports (review_id, reporter_id, reason, detail) values (p_review_id, uid, p_reason, p_detail);
end $$;
revoke execute on function public.report_review(bigint, text, text) from public, anon;
grant execute on function public.report_review(bigint, text, text) to authenticated;

-- แอดมินปิดเรื่อง: ซ่อนรีวิว (ปิดทุกรายงานของรีวิวนั้น) หรือยกเลิกรายงาน · สอดคล้องกับ admin_resolve_reports
create or replace function public.admin_resolve_review_reports(p_review_id bigint, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_action is null or p_action not in ('hide', 'dismiss') then raise exception 'คำสั่งไม่ถูกต้อง'; end if;
  -- ล็อกแถวรีวิวกันแอดมินสองคนกดพร้อมกัน
  perform 1 from public.reviews where id = p_review_id for update;
  if not found then raise exception 'ไม่พบรีวิว'; end if;
  if p_action = 'hide' then
    perform public.admin_set_review_hidden(p_review_id, true);
  end if;
  update public.review_reports set status = case when p_action = 'hide' then 'actioned' else 'dismissed' end,
    admin_note = nullif(left(trim(p_note), 500), ''), reviewed_by = auth.uid(), reviewed_at = now()
  where review_id = p_review_id and status = 'open';
  get diagnostics n = row_count;
  perform public.log_admin(case when p_action = 'hide' then 'review_report_actioned' else 'review_report_dismissed' end, p_review_id::text,
    jsonb_build_object('reports', n, 'note', p_note));
end $$;
revoke execute on function public.admin_resolve_review_reports(bigint, text, text) from public, anon;
grant execute on function public.admin_resolve_review_reports(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3) แจ้งเตือนแอดมินเมื่อมีรายงานใหม่ (กระดิ่งรายคนของแอดมินทุกคน)
--    แจ้งเฉพาะรายงานแรกที่ยังเปิดอยู่ของประกาศ/รีวิวนั้น กันกระดิ่งท่วมเมื่อมีคนรายงานซ้ำหลายคน
--    ไม่ใส่รายละเอียดที่ผู้รายงานพิมพ์ลงในแจ้งเตือน (ดูในหน้าแอดมินแทน)
-- ---------------------------------------------------------------------
create or replace function public.notif_on_post_report()
returns trigger language plpgsql security definer set search_path = '' as $$
declare dorm text;
begin
  if exists (select 1 from public.post_reports where post_id = new.post_id and status = 'open' and id <> new.id) then return new; end if;
  select dorm_name into dorm from public.posts where id = new.post_id;
  perform public.notify(pr.id, 'system', 'มีรายงานประกาศใหม่' || case when new.reason = 'spam' then ' (สแปม)' else '' end,
    coalesce(dorm, 'ประกาศที่ ' || new.post_id), '/admin?tab=reports')
  from public.profiles pr where pr.role = 'admin' and pr.banned_at is null;
  return new;
end $$;
revoke execute on function public.notif_on_post_report() from public, anon, authenticated;
drop trigger if exists post_reports_notif on public.post_reports;
create trigger post_reports_notif after insert on public.post_reports for each row execute function public.notif_on_post_report();

create or replace function public.notif_on_review_report()
returns trigger language plpgsql security definer set search_path = '' as $$
declare dorm text;
begin
  if exists (select 1 from public.review_reports where review_id = new.review_id and status = 'open' and id <> new.id) then return new; end if;
  select po.dorm_name into dorm from public.reviews rv join public.posts po on po.id = rv.post_id where rv.id = new.review_id;
  perform public.notify(pr.id, 'system', 'มีรายงานรีวิวใหม่' || case when new.reason = 'spam' then ' (สแปม)' else '' end,
    coalesce(dorm, 'รีวิวที่ ' || new.review_id), '/admin?tab=reviews')
  from public.profiles pr where pr.role = 'admin' and pr.banned_at is null;
  return new;
end $$;
revoke execute on function public.notif_on_review_report() from public, anon, authenticated;
drop trigger if exists review_reports_notif on public.review_reports;
create trigger review_reports_notif after insert on public.review_reports for each row execute function public.notif_on_review_report();

-- ---------------------------------------------------------------------
-- 4) PDPA: ส่งออกข้อมูลผู้ใช้ให้รวมรายงานรีวิวที่ผู้ใช้ส่งด้วย (เหมือน 20261129000007 + review_reports_made)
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
    'reports_made', (select coalesce(jsonb_agg(to_jsonb(pr) order by pr.created_at), '[]') from public.post_reports pr where pr.reporter_id = p_user),
    'review_reports_made', (select coalesce(jsonb_agg(to_jsonb(rr) order by rr.created_at), '[]') from public.review_reports rr where rr.reporter_id = p_user)
  ) into r;
  perform public.log_admin('pdpa_export', p_user::text, '{}'::jsonb);
  return r;
end $$;
revoke execute on function public.admin_export_user(uuid) from public, anon;
grant execute on function public.admin_export_user(uuid) to authenticated;
