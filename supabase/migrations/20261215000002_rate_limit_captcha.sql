-- =====================================================================
-- Rate limit + CAPTCHA ตอนจองห้อง
--
-- 1) rate limit กลาง: นับจำนวนครั้งต่อผู้ใช้ต่อการกระทำในช่วงเวลา (เช่น จองได้ 5 ครั้งต่อ 10 นาที)
--    ติดเป็น trigger ที่ตาราง จึงกันได้ทั้งเรียกผ่าน RPC และยิงตรงด้วย API
--    · แอดมินและงานของระบบ (service role, cron: auth.uid() เป็น null) ไม่ถูกจำกัด
--    · ของเดิมยังอยู่: จองได้ 10 ครั้ง/วัน, ข้อความหาทีมงาน 30/วัน, ถูกใจสูงสุด 300, ตรวจสลิป 15/วัน
-- 2) CAPTCHA (Cloudflare Turnstile) ก่อนจองห้อง
--    edge function "captcha" ตรวจ token กับ Cloudflare แล้วบันทึกผ่านใน captcha_passes (อายุ 5 นาที ใช้ได้ครั้งเดียว)
--    การจองต้องมีใบผ่านนี้ เมื่อแอดมินเปิด app_settings.captcha_booking (ค่าเริ่มต้นปิด เพื่อไม่ให้เว็บพังก่อนตั้งค่า key)
-- =====================================================================

create table if not exists public.rate_hits (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists rate_hits_lookup on public.rate_hits (user_id, action, at);
alter table public.rate_hits enable row level security; -- ไม่มี policy = ผู้ใช้อ่าน/เขียนตรงไม่ได้
revoke all on public.rate_hits from public, anon, authenticated;

/** นับครั้งและบันทึก · เกินโควตา = ยกเลิกทั้งรายการพร้อมข้อความ p_msg */
create or replace function public.rate_limit(p_action text, p_max int, p_window interval, p_msg text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null or public.is_admin() then return; end if;
  -- กดพร้อมกันหลายแท็บ: เข้าคิวทีละคำขอของผู้ใช้คนเดียวกัน จะได้นับไม่พลาด
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_action, 0));
  select count(*) into n from public.rate_hits
    where user_id = uid and action = p_action and at > now() - p_window;
  if n >= p_max then raise exception '%', p_msg using hint = 'rate_limit'; end if;
  insert into public.rate_hits (user_id, action) values (uid, p_action);
end $$;
revoke execute on function public.rate_limit(text, int, interval, text) from public, anon, authenticated;

/** trigger กลาง: guard_rate('ชื่อการกระทำ', 'จำนวนครั้ง', 'ช่วงเวลา', 'ข้อความเมื่อเกิน') */
create or replace function public.guard_rate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.rate_limit(tg_argv[0], tg_argv[1]::int, tg_argv[2]::interval, tg_argv[3]);
  return new;
end $$;
revoke execute on function public.guard_rate() from public, anon, authenticated;

-- จองห้อง (ล็อกห้อง): กันบอทไล่ล็อกห้องว่างทีละห้อง · เดิมจำกัดแค่ 10 ครั้ง/วัน
drop trigger if exists requests_rate on public.requests;
create trigger requests_rate before insert on public.requests for each row
  execute function public.guard_rate('booking', '5', '10 minutes', 'จองถี่เกินไป ลองใหม่อีกครั้งในอีก 10 นาที');

-- ลงประกาศใหม่
drop trigger if exists posts_rate on public.posts;
create trigger posts_rate before insert on public.posts for each row
  execute function public.guard_rate('post', '10', '1 day', 'ลงประกาศใหม่ได้สูงสุด 10 ประกาศต่อวัน ลองใหม่พรุ่งนี้');

-- รายงานประกาศ
drop trigger if exists post_reports_rate on public.post_reports;
create trigger post_reports_rate before insert on public.post_reports for each row
  execute function public.guard_rate('report', '10', '1 hour', 'รายงานได้สูงสุด 10 ครั้งต่อชั่วโมง ลองใหม่ภายหลัง');

-- รีวิว
drop trigger if exists reviews_rate on public.reviews;
create trigger reviews_rate before insert on public.reviews for each row
  execute function public.guard_rate('review', '10', '1 hour', 'รีวิวได้สูงสุด 10 ครั้งต่อชั่วโมง ลองใหม่ภายหลัง');

-- ขอคืนเงิน / แจ้งปัญหา
drop trigger if exists disputes_rate on public.disputes;
create trigger disputes_rate before insert on public.disputes for each row
  execute function public.guard_rate('dispute', '10', '1 day', 'แจ้งปัญหาได้สูงสุด 10 เรื่องต่อวัน ถ้าเร่งด่วนส่งข้อความหาทีมงาน');

-- ส่งเอกสารยืนยันตัวตน
drop trigger if exists verifications_rate on public.verifications;
create trigger verifications_rate before insert on public.verifications for each row
  execute function public.guard_rate('verify', '5', '1 day', 'ส่งเอกสารยืนยันตัวตนได้สูงสุด 5 ครั้งต่อวัน ลองใหม่พรุ่งนี้');

-- ข้อความหาทีมงาน: เดิมจำกัด 30/วัน เพิ่มกันรัว
drop trigger if exists support_burst on public.support_messages;
create trigger support_burst before insert on public.support_messages for each row
  execute function public.guard_rate('support', '10', '10 minutes', 'ส่งข้อความถี่เกินไป รอสักครู่แล้วส่งใหม่');

-- กดถูกใจ/เลิกถูกใจรัวๆ (เดิมจำกัดแค่จำนวนรวม 300)
drop trigger if exists favorites_rate on public.favorites;
create trigger favorites_rate before insert on public.favorites for each row
  execute function public.guard_rate('favorite', '60', '10 minutes', 'กดถูกใจถี่เกินไป รอสักครู่');

-- ล้างบันทึกเก่าทุกชั่วโมง (ช่วงเวลายาวสุดที่ใช้คือ 1 วัน)
select cron.schedule('horpak-rate-hits-cleanup', '17 * * * *', $cron$
  delete from public.rate_hits where at < now() - interval '2 days';
  delete from public.captcha_passes where passed_at < now() - interval '1 hour';
$cron$);

-- ---------------------------------------------------------------------
-- CAPTCHA ก่อนจองห้อง
-- ---------------------------------------------------------------------
alter table public.app_settings add column if not exists captcha_booking boolean not null default false;

create table if not exists public.captcha_passes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  passed_at timestamptz not null default now()
);
alter table public.captcha_passes enable row level security; -- เขียนได้เฉพาะ edge function (service role)
revoke all on public.captcha_passes from public, anon, authenticated;

create or replace function public.guard_booking_captcha()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if coalesce((select captcha_booking from public.app_settings limit 1), false) then
    -- ใช้ใบผ่านได้ครั้งเดียว: จองครั้งต่อไปต้องยืนยันใหม่
    delete from public.captcha_passes where user_id = auth.uid() and passed_at > now() - interval '5 minutes';
    if not found then
      raise exception 'กรุณายืนยันว่าไม่ใช่บอทก่อนจอง (ติ๊กช่องยืนยันแล้วกดอีกครั้ง)' using hint = 'captcha';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_booking_captcha() from public, anon, authenticated;
drop trigger if exists requests_captcha on public.requests;
create trigger requests_captcha before insert on public.requests for each row execute function public.guard_booking_captcha();

/** แอดมินเปิด/ปิด CAPTCHA ตอนจอง · เปิดหลังตั้ง TURNSTILE_SECRET และ NEXT_PUBLIC_TURNSTILE_SITE_KEY แล้วเท่านั้น */
create or replace function public.admin_set_captcha(p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  update public.app_settings set captcha_booking = coalesce(p_on, false) where id = true;
  perform public.log_admin('settings_update', 'app_settings', jsonb_build_object('captcha_booking', coalesce(p_on, false)));
  return coalesce(p_on, false);
end $$;
revoke execute on function public.admin_set_captcha(boolean) from public, anon;
grant execute on function public.admin_set_captcha(boolean) to authenticated;
