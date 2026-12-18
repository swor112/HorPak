-- บ้านเช่า: จำนวนห้องนอน + ค่าจองคิดรวมเงินประกัน · บัญชีทดสอบข้ามการชำระค่าจองได้
--   1) rooms.bedrooms (1–20 หรือว่าง) แทนช่อง "ผู้เช่า" ของบ้านเช่า
--      ไม่มี grant รายคอลัมน์บน rooms (เจ้าของเขียนผ่าน policy "rooms: owner insert/update") จึงใส่/แก้ได้ทันที
--   2) ค่าจองบ้านเช่า = booking_rate × (ค่าเช่าเดือนแรก + เงินประกัน) · หอให้เช่า/ขายต่อสัญญาคงเดิม
--      ต้องตรงกับ bookingBase() ใน lib/fees.ts · guard_room_update ห้ามแก้ deposit ระหว่างมีผู้จองอยู่แล้ว (20261130000003)
--   3) payment_testers + test_skip_payment(): บัญชีที่ผู้ดูแลใส่ไว้ (ผ่าน SQL/service role) ข้ามการโอนเพื่อทดสอบระบบได้
--      แถว payments ของการทดสอบมี is_test = true · ไม่นับเป็นรายได้ · ไม่เปิดเรื่องคืนเงิน
--      ใช้ได้เฉพาะประกาศที่เจ้าของก็อยู่ใน payment_testers (ไม่สร้างการจองปลอมบนประกาศของเจ้าของจริง)

-- ---------------------------------------------------------------------
-- 1) จำนวนห้องนอน
-- ---------------------------------------------------------------------
alter table public.rooms add column if not exists bedrooms smallint;
alter table public.rooms drop constraint if exists rooms_bedrooms_check;
alter table public.rooms add constraint rooms_bedrooms_check check (bedrooms is null or bedrooms between 1 and 20);

-- ---------------------------------------------------------------------
-- 2) ฐานคิดค่าจอง (create_request ล็อกยอดไว้ใน requests.student_fee ตอนจอง คำขอเดิมจึงไม่เปลี่ยน)
-- ---------------------------------------------------------------------
create or replace function public.booking_base_price(p public.posts, r public.rooms)
returns int language sql immutable set search_path = '' as $$
  select case p.kind
    when 'resale' then coalesce(r.ask_price, r.month_price)
    when 'house' then r.month_price + r.deposit
    else r.month_price end;
$$;
revoke execute on function public.booking_base_price(public.posts, public.rooms) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3) บัญชีทดสอบการชำระเงิน
-- ---------------------------------------------------------------------
-- ไม่มี policy: อ่าน/เขียนได้เฉพาะ service role / SQL Editor · ผู้ใช้รู้สถานะตัวเองผ่าน is_payment_tester()
create table if not exists public.payment_testers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  note text check (coalesce(length(note), 0) <= 200),
  created_at timestamptz not null default now()
);
alter table public.payment_testers enable row level security;
revoke all on table public.payment_testers from public, anon, authenticated;

create or replace function public.is_payment_tester()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.payment_testers where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_payment_tester() from public, anon;
grant execute on function public.is_payment_tester() to authenticated;

-- แถวทดสอบ: แยกจากเงินจริงด้วยคอลัมน์ (ไม่พึ่ง ref ที่เป็นข้อความอิสระ)
alter table public.payments add column if not exists is_test boolean not null default false;

-- ข้ามการโอน: สร้างการชำระแบบทดสอบ (อนุมัติแล้ว) แล้วยืนยันการจองผ่าน booking_confirm ตามทางปกติ
create or replace function public.test_skip_payment(p_request_id bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); req public.requests; ro public.rooms; po public.posts; pay public.payments; res text;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if not public.is_payment_tester() then raise exception 'บัญชีนี้ใช้ปุ่มทดสอบไม่ได้'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  -- ล็อกคำขอก่อนห้อง (ลำดับเดียวกับ booking_confirm กัน deadlock)
  select * into req from public.requests where id = p_request_id and student_id = uid for update;
  if not found then raise exception 'ไม่พบการจองนี้'; end if;
  if req.status <> 'stpay' or req.student_deadline <= now() then
    raise exception 'การจองนี้หมดเวลาชำระหรือไม่อยู่ในขั้นชำระแล้ว';
  end if;
  if coalesce(req.student_fee, 0) < 1 then raise exception 'ยอดค่าจองไม่ถูกต้อง กรุณาติดต่อทีมงาน'; end if;
  if exists (select 1 from public.payments where request_id = req.id and status = 'pending') then
    raise exception 'ส่งสลิปแล้ว รอทีมงานตรวจ';
  end if;
  -- ห้องต้องยังจองได้ ไม่งั้น booking_confirm จะเปิดเรื่องคืนเงินจริงให้ยอดทดสอบ
  select * into ro from public.rooms where id = req.room_id for update;
  select * into po from public.posts where id = ro.post_id;
  if ro.status <> 'available' or po.status <> 'active' or po.admin_hidden
     or exists (select 1 from public.requests where room_id = req.room_id and id <> req.id and status in ('wait', 'stpay', 'open')) then
    raise exception 'ห้องนี้ไม่ว่างแล้ว';
  end if;
  -- ข้ามได้เฉพาะประกาศของบัญชีทดสอบ: การจองจริงบนประกาศของเจ้าของจริงจะได้รหัสการจองไปขอลดค่าเช่า
  -- เห็นเบอร์/LINE ฟรี และห้องติดจองจนกลายเป็น "เต็ม" เองใน 48 ชม. ทั้งที่ไม่มีเงินเข้า
  -- เจ้าของประกาศต้องเป็นบัญชีทดสอบ หรือบัญชีแอดมิน (เจ้าของเว็บลงประกาศทดสอบเองได้ ปุ่มยังเห็นแค่บัญชีทดสอบ)
  if not exists (select 1 from public.payment_testers where user_id = po.owner_id)
     and not exists (select 1 from public.profiles where id = po.owner_id and role = 'admin') then
    raise exception 'ปุ่มทดสอบใช้ได้เฉพาะประกาศของบัญชีทดสอบ';
  end if;

  -- slip_path ต้องไม่ว่างและไม่ซ้ำ: ใช้ path ปลอมต่อคำขอ (1 คำขอข้ามได้ครั้งเดียวเพราะสถานะเป็น open แล้ว)
  -- ตั้ง slip_purged_at ไว้เลย งานล้างสลิปจะได้ไม่ไปลบไฟล์ที่ไม่มีอยู่จริง
  insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path, status, is_test, reviewed_at, slip_purged_at)
  values (uid, 'booking_fee', req.student_fee, req.id, 'TEST-SKIP', 'test-skip/' || req.id, 'approved', true, now(), now())
  returning * into pay;
  res := public.booking_confirm(pay.id);
  if res <> 'open' then raise exception 'ยืนยันการจองแบบทดสอบไม่สำเร็จ (%)', res; end if;
  perform public.log_admin('test_skip_payment', req.id::text,
    jsonb_build_object('payment_id', pay.id, 'amount', pay.amount, 'room_id', req.room_id));
  return res;
end $$;
revoke execute on function public.test_skip_payment(bigint) from public, anon;
grant execute on function public.test_skip_payment(bigint) to authenticated;

-- ยอดทดสอบไม่ใช่เงินจริง: ไม่เปิดเรื่องคืนเงิน/ข้อพิพาท (ทั้งที่ระบบเปิดเองตอนยกเลิกการจอง และที่ผู้ใช้แจ้งเอง)
create or replace function public.guard_dispute_test_payment()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.payments where id = new.payment_id and is_test) then return null; end if;
  return new;
end $$;
revoke execute on function public.guard_dispute_test_payment() from public, anon, authenticated;
drop trigger if exists disputes_skip_test_payment on public.disputes;
create trigger disputes_skip_test_payment before insert on public.disputes
  for each row execute function public.guard_dispute_test_payment();

-- ---------------------------------------------------------------------
-- 4) ภาพรวมแอดมิน: รายได้ไม่นับยอดทดสอบ
--    คัดลอกจาก 20261218000003_dashboard_house.sql แก้แค่ revenue และ daily.revenue (เพิ่ม and not is_test)
-- ---------------------------------------------------------------------
create or replace function public.admin_dashboard(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d int := least(greatest(coalesce(p_days, 30), 1), 365);
  since timestamptz := date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok' - make_interval(days => d - 1);
  prev timestamptz := since - make_interval(days => d);
  r jsonb;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;

  select jsonb_build_object(
    'days', d,
    'since', since,
    'revenue', (select jsonb_build_object(
        'period', coalesce(sum(amount) filter (where reviewed_at >= since), 0),
        'prev', coalesce(sum(amount) filter (where reviewed_at >= prev and reviewed_at < since), 0),
        'all_time', coalesce(sum(amount), 0),
        'booking_fee', coalesce(sum(amount) filter (where reviewed_at >= since and kind = 'booking_fee'), 0),
        'legacy', coalesce(sum(amount) filter (where reviewed_at >= since and kind <> 'booking_fee'), 0),
        'auto', count(*) filter (where reviewed_at >= since and verified_by = 'slipok'),
        'count', count(*) filter (where reviewed_at >= since))
      from public.payments where status = 'approved' and not is_test),
    'refunds', (select jsonb_build_object(
        'period', coalesce(sum(refunded_amount) filter (where refunded_at >= since), 0),
        'count', count(*) filter (where refunded_at >= since and refunded_amount > 0))
      from public.payments),
    'reports_open', (select count(distinct post_id) from public.post_reports where status = 'open'),
    'disputes_open', (select count(*) from public.disputes where status in ('open', 'investigating')),
    'payments', (select jsonb_build_object(
        'pending', count(*) filter (where status = 'pending'),
        'pending_amount', coalesce(sum(amount) filter (where status = 'pending'), 0),
        'rejected', count(*) filter (where status = 'rejected' and reviewed_at >= since))
      from public.payments),
    'users', (select jsonb_build_object(
        'total', count(*),
        'new', count(*) filter (where created_at >= since),
        'new_prev', count(*) filter (where created_at >= prev and created_at < since),
        'verified', count(*) filter (where verify_status = 'approved'),
        'banned', count(*) filter (where banned_at is not null),
        'admins', count(*) filter (where role = 'admin'))
      from public.profiles),
    'verifications', (select jsonb_build_object(
        'pending', count(*) filter (where status = 'pending'),
        'approved', count(*) filter (where status = 'approved' and reviewed_at >= since),
        'rejected', count(*) filter (where status = 'rejected' and reviewed_at >= since))
      from public.verifications),
    'posts', (select jsonb_build_object(
        'active', count(*) filter (where status = 'active' and not admin_hidden),
        'active_rent', count(*) filter (where status = 'active' and not admin_hidden and kind = 'rent'),
        'active_resale', count(*) filter (where status = 'active' and not admin_hidden and kind = 'resale'),
        'active_house', count(*) filter (where status = 'active' and not admin_hidden and kind = 'house'),
        'system_hidden', count(*) filter (where status = 'hidden' and not admin_hidden),
        'admin_hidden', count(*) filter (where admin_hidden and status <> 'closed'),
        'new', count(*) filter (where created_at >= since),
        'closed', count(*) filter (where status = 'closed'))
      from public.posts),
    'rooms', (select jsonb_build_object(
        'listed', count(*) filter (where p.status = 'active' and not p.admin_hidden),
        'available', count(*) filter (where p.status = 'active' and not p.admin_hidden and ro.status = 'available'),
        'rented', count(*) filter (where ro.status = 'rented'),
        'locked', (select count(*) from public.requests where status in ('wait', 'stpay')),
        'avg_rent', (select round(avg(r2.month_price)) from public.rooms r2 join public.posts p2 on p2.id = r2.post_id
                     where p2.kind in ('rent', 'house') and p2.status = 'active' and not p2.admin_hidden and r2.status = 'available'))
      from public.rooms ro join public.posts p on p.id = ro.post_id),
    'requests', (select jsonb_build_object(
        'new', count(*) filter (where created_at >= since),
        'new_prev', count(*) filter (where created_at >= prev and created_at < since),
        'stpay', count(*) filter (where status = 'stpay'),
        'paid', count(*) filter (where created_at >= since and discount_code is not null),
        'open', count(*) filter (where status = 'open' and created_at >= since),
        'expired_student', count(*) filter (where status = 'expired' and expire_reason = 'student' and created_at >= since),
        'expired_closed', count(*) filter (where status = 'expired' and expire_reason = 'closed' and created_at >= since),
        'cancelled', count(*) filter (where status = 'cancelled' and created_at >= since))
      from public.requests),
    'support', (select jsonb_build_object(
        'unread_users', count(distinct user_id) filter (where not from_admin and not read_by_admin),
        'messages', count(*) filter (where created_at >= since and not from_admin))
      from public.support_messages),
    'reviews', (select jsonb_build_object(
        'count', count(*) filter (where not hidden),
        'avg', round(avg(stars) filter (where not hidden), 2),
        'hidden', count(*) filter (where hidden))
      from public.reviews),
    'top_zones', (select coalesce(jsonb_agg(z order by z.requests desc, z.zone), '[]'::jsonb) from (
        select p.zone, count(*) as requests from public.requests rq
        join public.rooms ro on ro.id = rq.room_id join public.posts p on p.id = ro.post_id
        where rq.created_at >= since group by p.zone order by count(*) desc limit 7) z),
    'daily', (select jsonb_agg(jsonb_build_object(
          'day', to_char(g.day, 'YYYY-MM-DD'),
          'revenue', (select coalesce(sum(amount), 0) from public.payments
                      where status = 'approved' and not is_test and (reviewed_at at time zone 'Asia/Bangkok')::date = g.day::date),
          'requests', (select count(*) from public.requests where (created_at at time zone 'Asia/Bangkok')::date = g.day::date),
          'users', (select count(*) from public.profiles where (created_at at time zone 'Asia/Bangkok')::date = g.day::date)
        ) order by g.day)
      from generate_series((since at time zone 'Asia/Bangkok')::date, (now() at time zone 'Asia/Bangkok')::date, interval '1 day') as g(day))
  ) into r;
  return r;
end $$;
revoke execute on function public.admin_dashboard(int) from public, anon;
grant execute on function public.admin_dashboard(int) to authenticated;
