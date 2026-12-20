-- =====================================================================
-- ยืนยันสถานะห้องทุก N วัน (ค่าเริ่มต้น 7 วัน แอดมินแก้ได้ 1–60 วัน)
--   * เจ้าของโพสต์กดปุ่มเดียว "ยืนยันสถานะห้อง" = ยืนยันทั้งประกาศ ไม่ต้องแก้ทีละห้อง
--   * ไม่กดภายใน N วัน → ประกาศถูกปิดเป็นส่วนตัวอัตโนมัติ (คนทั่วไปมองไม่เห็น จองไม่ได้)
--     เจ้าของ/แอดมินยังเห็นเหมือนเดิม กดยืนยันเมื่อไหร่ ประกาศกลับมาแสดงทันที
--   * ลงประกาศใหม่ = นับเป็นยืนยันแล้ว · ประกาศเดิมทั้งหมดเริ่มนับใหม่จากตอนที่ใช้ migration นี้
--   * แจ้งเตือนในกระดิ่ง 1 วันก่อนถูกปิด และตอนถูกปิด (cron วันละครั้ง)
-- =====================================================================

alter table public.app_settings add column if not exists status_confirm_days int not null default 7;
alter table public.app_settings drop constraint if exists app_settings_status_confirm_days;
alter table public.app_settings add constraint app_settings_status_confirm_days check (status_confirm_days between 1 and 60);

alter table public.posts add column if not exists status_confirmed_at timestamptz not null default now();
-- กันแจ้งเตือนซ้ำ: เตือนรอบนี้ไปแล้วหรือยัง (ล้างเมื่อกดยืนยัน)
alter table public.posts add column if not exists confirm_warned_at timestamptz;
alter table public.posts add column if not exists confirm_hidden_notified_at timestamptz;
create index if not exists posts_status_confirmed_at_idx on public.posts (status_confirmed_at);

-- เวลาตัด: ยืนยันก่อนเวลานี้ = หมดอายุ
create or replace function public.confirm_cutoff()
returns timestamptz language sql stable security definer set search_path = '' as $$
  select now() - make_interval(days => coalesce((select status_confirm_days from public.app_settings limit 1), 7));
$$;
revoke execute on function public.confirm_cutoff() from public;
grant execute on function public.confirm_cutoff() to anon, authenticated;

-- เจ้าของแก้ status_confirmed_at เองตรงตารางไม่ได้ (ต้องผ่านปุ่ม = confirm_post_status) · ลงประกาศใหม่ = ยืนยันแล้ว
create or replace function public.guard_post_confirm()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.status_confirmed_at := now();
      new.confirm_warned_at := null;
      new.confirm_hidden_notified_at := null;
    else
      new.status_confirmed_at := old.status_confirmed_at;
      new.confirm_warned_at := old.confirm_warned_at;
      new.confirm_hidden_notified_at := old.confirm_hidden_notified_at;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_post_confirm() from public, anon, authenticated;
drop trigger if exists guard_post_confirm on public.posts;
create trigger guard_post_confirm before insert or update on public.posts
  for each row execute function public.guard_post_confirm();

-- ปุ่มเดียว: ยืนยันสถานะห้อง (ประกาศเดียว หรือทุกประกาศของฉันเมื่อ p_post_id = null)
create or replace function public.confirm_post_status(p_post_id bigint default null)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  update public.posts set status_confirmed_at = now(), confirm_warned_at = null, confirm_hidden_notified_at = null
  where owner_id = uid and status = 'active' and (p_post_id is null or id = p_post_id);
  get diagnostics n = row_count;
  if p_post_id is not null and n = 0 then raise exception 'ไม่พบประกาศนี้ หรือประกาศปิดอยู่'; end if;
  return n;
end $$;
revoke execute on function public.confirm_post_status(bigint) from public, anon;
grant execute on function public.confirm_post_status(bigint) to authenticated;

-- คนทั่วไปเห็นเฉพาะประกาศที่ยืนยันภายใน N วัน · เจ้าของ/แอดมินเห็นทั้งหมด
drop policy if exists "posts: public active" on public.posts;
create policy "posts: public active" on public.posts for select
  using ((status = 'active' and not admin_hidden and status_confirmed_at > (select public.confirm_cutoff()))
    or owner_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "rooms: visible with post" on public.rooms;
create policy "rooms: visible with post" on public.rooms for select
  using (exists (select 1 from public.posts p where p.id = post_id
    and ((p.status = 'active' and not p.admin_hidden and p.status_confirmed_at > (select public.confirm_cutoff()))
      or p.owner_id = (select auth.uid()) or (select public.is_admin()))));
drop policy if exists "photos: visible with post" on public.post_photos;
create policy "photos: visible with post" on public.post_photos for select
  using (exists (select 1 from public.posts p where p.id = post_id
    and ((p.status = 'active' and not p.admin_hidden and p.status_confirmed_at > (select public.confirm_cutoff()))
      or p.owner_id = (select auth.uid()) or (select public.is_admin()))));

-- จองประกาศที่ถูกปิดเพราะไม่ยืนยันไม่ได้ (create_request เป็น security definer จึงไม่ผ่าน RLS)
create or replace function public.guard_request_confirmed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.rooms r join public.posts p on p.id = r.post_id
             where r.id = new.room_id and p.status_confirmed_at <= public.confirm_cutoff()) then
    raise exception 'ประกาศนี้ปิดชั่วคราว (เจ้าของยังไม่ยืนยันสถานะห้อง)';
  end if;
  return new;
end $$;
revoke execute on function public.guard_request_confirmed() from public, anon, authenticated;
drop trigger if exists guard_request_confirmed on public.requests;
create trigger guard_request_confirmed before insert on public.requests
  for each row execute function public.guard_request_confirmed();

-- แอดมินตั้งจำนวนวันได้ (ฟังก์ชันเดิม + status_confirm_days)
create or replace function public.admin_update_settings(p jsonb)
returns public.app_settings language plpgsql security definer set search_path = '' as $$
declare o public.app_settings; n public.app_settings;
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_update_settings')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select * into o from public.app_settings limit 1;
  begin
    update public.app_settings set
      booking_rate = coalesce((p ->> 'booking_rate')::numeric, booking_rate),
      booking_pay_min = coalesce((p ->> 'booking_pay_min')::int, booking_pay_min),
      reserve_hold_h = coalesce((p ->> 'reserve_hold_h')::numeric, reserve_hold_h),
      max_active_requests = coalesce((p ->> 'max_active_requests')::int, max_active_requests),
      rerequest_cooldown_h = coalesce((p ->> 'rerequest_cooldown_h')::numeric, rerequest_cooldown_h),
      status_confirm_days = coalesce((p ->> 'status_confirm_days')::int, status_confirm_days)
    where id = true
    returning * into n;
  exception
    when check_violation then raise exception 'ค่าที่ใส่เกินกรอบที่อนุญาต (ค่าจอง 0.1–20%%, เวลาชำระ 5–1,440 นาที, ติดจอง 1–720 ชม., จองค้างพร้อมกัน 1–10 ห้อง, จองซ้ำ 0–168 ชม., ยืนยันสถานะห้อง 1–60 วัน)';
    when invalid_text_representation then raise exception 'กรุณาใส่ตัวเลขให้ถูกต้อง';
  end;
  perform public.log_admin('settings_update', 'app_settings', jsonb_build_object('old', to_jsonb(o), 'new', to_jsonb(n)));
  return n;
end $$;
revoke execute on function public.admin_update_settings(jsonb) from public, anon;
grant execute on function public.admin_update_settings(jsonb) to authenticated;

-- แจ้งเตือนในกระดิ่ง: เหลือ 1 วันก่อนถูกปิด · ถูกปิดแล้ว (ครั้งเดียวต่อรอบ)
create or replace function public.notify_status_confirm()
returns void language plpgsql security definer set search_path = '' as $$
declare cut timestamptz := public.confirm_cutoff(); x record;
begin
  for x in select id, owner_id, dorm_name from public.posts
           where status = 'active' and not admin_hidden and confirm_warned_at is null
             and status_confirmed_at > cut and status_confirmed_at <= cut + interval '1 day' loop
    perform public.notify(x.owner_id, 'system', 'พรุ่งนี้ประกาศจะถูกปิด: กดยืนยันสถานะห้อง',
      format('"%s" ยังไม่ได้ยืนยันสถานะห้อง ถ้าไม่กดยืนยันภายใน 24 ชม. ประกาศจะถูกปิดเป็นส่วนตัว คนทั่วไปจะมองไม่เห็น', left(x.dorm_name, 80)), '/seller');
    update public.posts set confirm_warned_at = now() where id = x.id;
  end loop;
  for x in select id, owner_id, dorm_name from public.posts
           where status = 'active' and not admin_hidden and confirm_hidden_notified_at is null and status_confirmed_at <= cut loop
    perform public.notify(x.owner_id, 'system', 'ประกาศถูกปิดเป็นส่วนตัว: กดยืนยันเพื่อเปิดอีกครั้ง',
      format('"%s" ไม่ได้ยืนยันสถานะห้องตามกำหนด ตอนนี้คนทั่วไปมองไม่เห็นประกาศนี้ กดปุ่มแดง "ยืนยันสถานะห้อง" ประกาศจะกลับมาแสดงทันที', left(x.dorm_name, 80)), '/seller');
    update public.posts set confirm_hidden_notified_at = now() where id = x.id;
  end loop;
end $$;
revoke execute on function public.notify_status_confirm() from public, anon, authenticated;

-- ทุกชั่วโมง นาทีที่ 23
select cron.unschedule('horpak-status-confirm') where exists (select 1 from cron.job where jobname = 'horpak-status-confirm');
select cron.schedule('horpak-status-confirm', '23 * * * *', $$select public.notify_status_confirm()$$);
