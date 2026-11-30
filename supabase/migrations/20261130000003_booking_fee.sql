-- =====================================================================
-- โครงสร้างรายได้ใหม่: เก็บ "ค่าจองห้อง 3%" จากผู้จองคนเดียว
--
-- เลิกทั้ง 3 ช่องทางเดิม:
--   * เจ้าของหอ 79 บาท / 30 วัน   → ยกเลิก (ลงประกาศและรับคนจองฟรี)
--   * คนขายต่อสัญญา 2% ของเงินประกัน → ยกเลิก
--   * นักศึกษา 1.5% หลังเจ้าของจ่าย  → แทนด้วยค่าจอง 3%
--
-- ขั้นตอนใหม่:
--   1) ผู้จองกด "จองห้อง" → ระบบล็อกห้องไว้ให้ booking_pay_min นาที (ค่าเริ่มต้น 30)
--      ยอดค่าจองล็อกไว้ในคำขอ: ห้องเช่า 3% ของค่าห้อง/เดือน · ขายต่อสัญญา 3% ของมูลค่าสัญญา (ราคาขายต่อ)
--   2) ผู้จองโอนผ่าน QR พร้อมเพย์ แล้วแนบสลิป → Edge Function "slip" ตรวจกับ SlipOK
--      ผ่าน = อนุมัติอัตโนมัติ · SlipOK ใช้ไม่ได้ชั่วคราว = ส่งให้แอดมินตรวจเอง (หน้า /admin ตรวจสลิป)
--   3) ชำระแล้ว → สถานะ open "จองสำเร็จ" · แจ้งเจ้าของหอ/ทีมงานทาง LINE ให้ติดต่อผู้จองกลับ
--   4) ห้องเต็ม / ผิดพลาด / ไม่พอใจ → เปิดเรื่องขอคืนเงิน (ข้อพิพาท) คืนเต็มจำนวน
--
-- เก็บคอลัมน์ประวัติเดิมไว้ (profiles.bill_until, posts.resale_paid, payments แบบเก่า) เพื่อทำบัญชีย้อนหลัง
-- แต่ไม่มีฟังก์ชันไหนใช้เป็นเงื่อนไขอีกแล้ว
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) ตั้งค่าระบบ: เหลือค่าจอง % + เวลาชำระ (นาที) · ลบค่าที่ใช้กับวิธีเก่า
-- ---------------------------------------------------------------------
alter table public.app_settings drop constraint if exists app_settings_bounds;
alter table public.app_settings rename column student_rate to booking_rate;
alter table public.app_settings add column booking_pay_min int not null default 30;
update public.app_settings set booking_rate = 0.03, booking_pay_min = 30;
alter table public.app_settings alter column booking_rate set default 0.03;
alter table public.app_settings
  drop column seller_fee, drop column bill_days, drop column resale_rate,
  drop column owner_window_h, drop column pay_window_h;
alter table public.app_settings add constraint app_settings_bounds check (
  booking_rate between 0.001 and 0.2 and booking_pay_min between 5 and 1440
  and open_hour between 0 and 23 and close_hour between 1 and 24 and close_hour > open_hour
  and max_active_requests between 1 and 10);

-- ---------------------------------------------------------------------
-- 2) การชำระเงิน: ประเภทใหม่ booking_fee + ผลตรวจ SlipOK
-- ---------------------------------------------------------------------
alter table public.payments drop constraint if exists payments_kind_check;
alter table public.payments add constraint payments_kind_check
  check (kind in ('booking_fee', 'owner_cycle', 'resale_fee', 'student_fee')); -- 3 แบบหลังเป็นประวัติเดิม
alter table public.payments add column if not exists verified_by text check (verified_by in ('slipok', 'admin'));
alter table public.payments add column if not exists slip_trans_ref text check (coalesce(length(slip_trans_ref), 0) <= 100);
alter table public.payments add column if not exists slip_check jsonb;
-- สลิปเดียวกัน (เลขอ้างอิงธนาคารเดียวกัน) ใช้จองได้ครั้งเดียว แม้จะอัปโหลดไฟล์ใหม่
create unique index if not exists payments_unique_trans_ref on public.payments (slip_trans_ref) where slip_trans_ref is not null;

-- บันทึกทุกครั้งที่ส่งสลิปไปตรวจ (ใช้จำกัดจำนวนครั้ง + ดูย้อนหลังว่าทำไมไม่ผ่าน)
create table public.slip_checks (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  request_id bigint references public.requests (id) on delete set null,
  result text not null check (result in ('approved', 'pending', 'rejected', 'error')),
  code int,
  message text check (coalesce(length(message), 0) <= 500),
  created_at timestamptz not null default now()
);
create index on public.slip_checks (user_id, created_at);
alter table public.slip_checks enable row level security;
create policy "slip checks: admin read" on public.slip_checks for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- 3) คำขอ: เลิกสถานะ wait (รอเจ้าของจ่าย) · stpay = จองแล้ว รอชำระค่าจอง · open = ชำระค่าจองแล้ว
-- ---------------------------------------------------------------------
alter table public.requests drop constraint if exists requests_expire_reason_check;
alter table public.requests add constraint requests_expire_reason_check
  check (expire_reason in ('owner', 'student', 'closed', 'system'));
-- คำขอที่ค้างรอเจ้าของหอจ่ายแบบเก่า: ปิดและคืนสิทธิ์ให้ผู้ขอ จองใหม่ได้ทันที
update public.requests set status = 'expired', expire_reason = 'system', updated_at = now() where status = 'wait';
-- ประกาศที่ระบบปิดเพราะไม่จ่าย 79 บาท / 2%: เปิดกลับ (ไม่แตะประกาศที่แอดมินซ่อน)
update public.posts set status = 'active', hidden_at = null where status = 'hidden' and not admin_hidden;

drop function if exists public.confirm_posts(bigint);
drop function if exists public.post_is_paid(public.posts);

-- ---------------------------------------------------------------------
-- 4) จองห้อง: ล็อกห้อง + ล็อกยอดค่าจอง (student_fee) ไว้ในคำขอ
-- ---------------------------------------------------------------------
create or replace function public.booking_base_price(p public.posts, r public.rooms)
returns int language sql immutable set search_path = '' as $$
  select case when p.kind = 'resale' then coalesce(r.ask_price, r.month_price) else r.month_price end;
$$;
revoke execute on function public.booking_base_price(public.posts, public.rooms) from public, anon, authenticated;

create or replace function public.create_request(p_room_id bigint, p_nickname text, p_phone text, p_line text, p_move text default null, p_budget text default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  r public.rooms; p public.posts; req public.requests; active_n int; today_n int; fee int;
  again timestamptz; mins int;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  if coalesce(trim(p_nickname), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_line), '') = '' then
    raise exception 'กรุณากรอกชื่อ เบอร์โทร และ LINE ID';
  end if;
  select count(*) into today_n from public.requests where student_id = uid and created_at > now() - interval '24 hours';
  if today_n >= 10 then raise exception 'จองได้สูงสุด 10 ครั้งต่อวัน ลองใหม่พรุ่งนี้'; end if;
  again := public.rerequest_available_at(p_room_id);
  if again is not null then
    mins := ceil(extract(epoch from (again - now())) / 60);
    raise exception 'คุณเพิ่งจองห้องนี้ไป จองซ้ำได้อีกใน %', case when mins >= 60 then (mins / 60) || ' ชม.' || case when mins % 60 > 0 then ' ' || (mins % 60) || ' นาที' else '' end else mins || ' นาที' end
      using hint = 'cooldown';
  end if;
  select * into r from public.rooms where id = p_room_id for update;
  if not found or r.status <> 'available' then raise exception 'ห้องนี้ไม่ว่างแล้ว'; end if;
  select * into p from public.posts where id = r.post_id;
  if p.status <> 'active' or p.admin_hidden then raise exception 'ประกาศนี้ปิดชั่วคราว'; end if;
  if p.owner_id = uid then raise exception 'จองประกาศของตัวเองไม่ได้'; end if;
  if exists (select 1 from public.requests where room_id = p_room_id and status in ('wait', 'stpay')) then
    raise exception 'มีผู้สนใจกำลังจองห้องนี้อยู่';
  end if;
  if exists (select 1 from public.requests where room_id = p_room_id and status = 'open') then
    raise exception 'ห้องนี้มีผู้จองแล้ว';
  end if;
  select count(*) into active_n from public.requests where student_id = uid and status in ('wait', 'stpay');
  if active_n >= s.max_active_requests then
    raise exception 'จองค้างชำระได้พร้อมกันสูงสุด % ห้อง', s.max_active_requests;
  end if;

  fee := greatest(round(public.booking_base_price(p, r) * s.booking_rate), 1);

  update public.profiles set nickname = left(trim(p_nickname), 40), phone = left(trim(p_phone), 20), line_id = left(trim(p_line), 50) where id = uid;
  insert into public.requests (room_id, student_id, nickname, move_month, budget, status, student_deadline, student_fee)
  values (p_room_id, uid, left(trim(p_nickname), 40), left(p_move, 30), left(p_budget, 40), 'stpay',
          now() + make_interval(mins => s.booking_pay_min), fee)
  returning * into req;
  return req;
end $$;
revoke execute on function public.create_request(bigint, text, text, text, text, text) from public, anon;
grant execute on function public.create_request(bigint, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5) ยืนยันการจองเมื่อเงินเข้า (ใช้ร่วมกันระหว่าง SlipOK และแอดมินตรวจเอง)
--    * คำขอยังรอชำระ → จองสำเร็จ
--    * หมดเวลาไปแล้วแต่ห้องยังว่าง → ฟื้นคำขอให้จองสำเร็จ (ผู้จองโอนช้าไม่กี่นาที)
--    * ห้องถูกคนอื่นจองไปแล้ว → บันทึกเงินไว้ และเปิดเรื่องคืนเงินเต็มจำนวนให้อัตโนมัติ
-- ---------------------------------------------------------------------
create or replace function public.booking_confirm(p_payment_id bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare pay public.payments; req public.requests; ro public.rooms; po public.posts; busy boolean;
begin
  select * into pay from public.payments where id = p_payment_id and kind = 'booking_fee' and status = 'approved';
  if not found then return 'skip'; end if;
  select * into req from public.requests where id = pay.request_id for update;
  if not found then return 'skip'; end if;
  if req.status = 'open' then return 'open'; end if;
  select * into ro from public.rooms where id = req.room_id;
  select * into po from public.posts where id = ro.post_id;
  select exists (select 1 from public.requests where room_id = req.room_id and id <> req.id and status in ('wait', 'stpay', 'open')) into busy;

  if req.status = 'stpay' or (req.status = 'expired' and req.expire_reason = 'student' and not busy
                              and ro.status = 'available' and po.status = 'active' and not po.admin_hidden) then
    update public.requests set status = 'open', expire_reason = null, updated_at = now(),
      discount_code = coalesce(discount_code, 'HS' || id || upper(substr(md5(random()::text), 1, 4)))
    where id = req.id;
    return 'open';
  end if;

  -- ชำระมาแล้วแต่จองไม่ได้ (ห้องไม่ว่าง / ยกเลิกไปแล้ว) → คืนเงินเต็มจำนวน
  if not exists (select 1 from public.disputes where payment_id = pay.id and status in ('open', 'investigating')) then
    insert into public.disputes (payment_id, opened_by, kind, detail)
    values (pay.id, pay.payer_id, 'refund', 'ระบบเปิดให้อัตโนมัติ: ชำระค่าจองแล้วแต่ห้องไม่ว่าง/หมดเวลาจอง คืนเงินเต็มจำนวน ' || pay.amount || ' บาท');
  end if;
  if pay.payer_id is not null then
    insert into public.support_messages (user_id, from_admin, body, read_by_admin)
    values (pay.payer_id, true, 'ได้รับค่าจอง ' || pay.amount || ' บาทแล้ว แต่ห้องนี้ไม่ว่างแล้ว ทีมงานจะโอนคืนเต็มจำนวนโดยเร็ว', true);
  end if;
  return 'refund';
end $$;
revoke execute on function public.booking_confirm(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6) ส่งสลิปให้แอดมินตรวจเอง (ใช้เมื่อระบบตรวจสลิปอัตโนมัติไม่พร้อม)
-- ---------------------------------------------------------------------
drop function if exists public.submit_payment(text, bigint, text, text);
create or replace function public.submit_payment(p_kind text, p_target bigint, p_slip_path text, p_ref text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); req public.requests; pay public.payments;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  if p_kind <> 'booking_fee' then raise exception 'เว็บยกเลิกค่าบริการแบบนี้แล้ว ไม่ต้องชำระ'; end if;
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> uid::text or p_slip_path ~ '\.\.' then
    raise exception 'ไฟล์สลิปไม่ถูกต้อง';
  end if;
  select * into req from public.requests where id = p_target and student_id = uid and status = 'stpay';
  if not found then raise exception 'การจองนี้หมดเวลาชำระหรือไม่อยู่ในขั้นชำระแล้ว'; end if;
  if coalesce(req.student_fee, 0) < 1 then raise exception 'ยอดค่าจองไม่ถูกต้อง กรุณาติดต่อทีมงาน'; end if;
  if exists (select 1 from public.payments where request_id = req.id and status = 'pending') then
    raise exception 'ส่งสลิปแล้ว รอทีมงานตรวจ';
  end if;
  if (select count(*) from public.payments where payer_id = uid and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'ส่งสลิปได้สูงสุด 20 ครั้งต่อวัน';
  end if;
  insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path)
  values (uid, 'booking_fee', req.student_fee, req.id, left(coalesce(p_ref, ''), 40), p_slip_path) returning * into pay;
  return pay;
end $$;
revoke execute on function public.submit_payment(text, bigint, text, text) from public, anon;
grant execute on function public.submit_payment(text, bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7) บันทึกผลตรวจสลิปจาก Edge Function "slip" (เรียกได้เฉพาะ service_role)
--    p_auto = true: SlipOK ยืนยันยอด/บัญชีผู้รับแล้ว → อนุมัติทันที
--    p_auto = false: ตรวจอัตโนมัติไม่ได้ → รอแอดมินตรวจ
-- ---------------------------------------------------------------------
create or replace function public.booking_record_slip(
  p_user uuid, p_request_id bigint, p_slip_path text, p_auto boolean,
  p_trans_ref text default null, p_amount int default null, p_check jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req public.requests; pay public.payments; res text;
begin
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> p_user::text or p_slip_path ~ '\.\.' then
    raise exception 'ไฟล์สลิปไม่ถูกต้อง';
  end if;
  select * into req from public.requests where id = p_request_id and student_id = p_user for update;
  if not found then raise exception 'ไม่พบการจองนี้'; end if;
  if req.status = 'open' then raise exception 'การจองนี้ชำระแล้ว'; end if;
  -- รับสลิปที่ชำระช้าได้ถ้าหมดเวลาเพราะยังไม่ได้ชำระ (booking_confirm ตัดสินต่อว่าจองได้หรือคืนเงิน)
  if not (req.status = 'stpay' or (p_auto and req.status = 'expired' and req.expire_reason = 'student')) then
    raise exception 'การจองนี้หมดเวลาชำระแล้ว กดจองใหม่ได้';
  end if;
  if p_auto and (p_amount is null or p_amount <> req.student_fee) then
    raise exception 'ยอดเงินในสลิปไม่ตรงกับค่าจอง % บาท', req.student_fee;
  end if;
  if exists (select 1 from public.payments where request_id = req.id and status = 'pending') then
    if not p_auto then raise exception 'ส่งสลิปแล้ว รอทีมงานตรวจ'; end if;
    -- เคยส่งให้แอดมินตรวจไว้ แล้วตรวจอัตโนมัติผ่านทีหลัง: ปิดใบเก่า
    update public.payments set status = 'rejected', reject_reason = 'ระบบตรวจสลิปใบใหม่ผ่านแล้ว', reviewed_at = now()
    where request_id = req.id and status = 'pending';
  end if;

  begin
    insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path, status, verified_by,
                                 slip_trans_ref, slip_check, reviewed_at)
    values (p_user, 'booking_fee', req.student_fee, req.id, left(coalesce(p_trans_ref, 'HS' || req.id), 40), p_slip_path,
            case when p_auto then 'approved' else 'pending' end, case when p_auto then 'slipok' end,
            nullif(left(p_trans_ref, 100), ''), p_check, case when p_auto then now() end)
    returning * into pay;
  exception when unique_violation then
    raise exception 'สลิปนี้ถูกใช้จองไปแล้ว' using hint = 'duplicate';
  end;

  if not p_auto then return jsonb_build_object('status', 'pending', 'payment_id', pay.id); end if;
  res := public.booking_confirm(pay.id);
  return jsonb_build_object('status', res, 'payment_id', pay.id);
end $$;
revoke execute on function public.booking_record_slip(uuid, bigint, text, boolean, text, int, jsonb) from public, anon, authenticated;
grant execute on function public.booking_record_slip(uuid, bigint, text, boolean, text, int, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 8) แอดมินตรวจสลิปเอง
-- ---------------------------------------------------------------------
create or replace function public.admin_review_payment(p_id bigint, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pay public.payments;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน'; end if;
  select * into pay from public.payments where id = p_id and status = 'pending' for update;
  if not found then raise exception 'ไม่พบสลิปที่รอตรวจ'; end if;
  update public.payments set status = case when p_approve then 'approved' else 'rejected' end,
    verified_by = case when p_approve then 'admin' end,
    reject_reason = p_reason, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  perform public.log_admin(case when p_approve then 'payment_approve' else 'payment_reject' end, p_id::text,
    jsonb_build_object('kind', pay.kind, 'amount', pay.amount, 'reason', p_reason));
  -- ค่าบริการแบบเก่าที่ค้างตรวจ: อนุมัติเพื่อบันทึกบัญชีเท่านั้น ไม่มีผลกับประกาศหรือคำขอแล้ว
  if p_approve and pay.kind = 'booking_fee' then perform public.booking_confirm(pay.id); end if;
end $$;
revoke execute on function public.admin_review_payment(bigint, boolean, text) from public, anon;
grant execute on function public.admin_review_payment(bigint, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 9) หมดเวลาชำระค่าจอง: ห้องกลับมาให้คนอื่นจองได้ทันที
--    (ข้ามถ้าส่งสลิปให้แอดมินตรวจไว้ก่อนหมดเวลา)
-- ---------------------------------------------------------------------
create or replace function public.expire_due()
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.requests r set status = 'expired', expire_reason = 'student', updated_at = now()
  where r.status = 'stpay' and r.student_deadline <= now()
    and not exists (select 1 from public.payments pa where pa.status = 'pending' and pa.request_id = r.id
                    and pa.created_at <= r.student_deadline);
end $$;
revoke execute on function public.expire_due() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 10) ข้อมูลติดต่อ: เจ้าของประกาศเห็นเบอร์/LINE ของผู้จองที่ชำระแล้ว เพื่อติดต่อกลับ
--     ผู้จองเห็นชื่อผู้ลงประกาศ + รหัสการจอง (เจ้าของหอและทีมงานเป็นฝ่ายติดต่อกลับ)
-- ---------------------------------------------------------------------
create or replace function public.get_request_contact(p_id bigint)
returns table (name text, phone text, line_id text, discount_code text)
language plpgsql stable security definer set search_path = '' as $$
declare req public.requests; p public.posts;
begin
  select * into req from public.requests where id = p_id;
  if not found or req.discount_code is null or req.status not in ('open', 'expired') then
    raise exception 'ยังไม่สามารถดูข้อมูลติดต่อได้';
  end if;
  select po.* into p from public.rooms ro join public.posts po on po.id = ro.post_id where ro.id = req.room_id;
  if auth.uid() = req.student_id then
    return query select p.poster_name, null::text, null::text, req.discount_code;
  elsif auth.uid() = p.owner_id or public.is_admin() then
    return query select req.nickname, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = req.student_id;
  else
    raise exception 'ไม่มีสิทธิ์';
  end if;
end $$;
revoke execute on function public.get_request_contact(bigint) from public, anon;
grant execute on function public.get_request_contact(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 11) เจ้าของหอแจ้งว่าห้องไม่ว่าง / ไม่ได้ข้อสรุปกับผู้จอง → ปล่อยห้อง + เปิดเรื่องคืนเงินเต็มจำนวนให้ผู้จอง
-- ---------------------------------------------------------------------
create or replace function public.reopen_room(p_room_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare rq record;
begin
  if not exists (select 1 from public.rooms ro join public.posts po on po.id = ro.post_id
                 where ro.id = p_room_id and po.owner_id = auth.uid()) then
    raise exception 'ไม่พบห้องของคุณ';
  end if;
  for rq in select r.id, r.student_id from public.requests r where r.room_id = p_room_id and r.status = 'open' for update loop
    update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now() where id = rq.id;
    insert into public.disputes (payment_id, opened_by, kind, detail)
    select pa.id, pa.payer_id, 'refund', 'ระบบเปิดให้อัตโนมัติ: เจ้าของหอแจ้งว่าห้องไม่ว่าง/ไม่ได้ข้อสรุป คืนค่าจองเต็มจำนวน ' || pa.amount || ' บาท'
    from public.payments pa
    where pa.request_id = rq.id and pa.kind = 'booking_fee' and pa.status = 'approved' and pa.refunded_amount < pa.amount
      and not exists (select 1 from public.disputes d where d.payment_id = pa.id and d.status in ('open', 'investigating'));
    insert into public.support_messages (user_id, from_admin, body, read_by_admin)
    values (rq.student_id, true, 'เจ้าของหอแจ้งว่าห้องที่คุณจองไม่ว่างแล้ว ทีมงานจะโอนค่าจองคืนเต็มจำนวนโดยเร็ว', true);
  end loop;
end $$;
revoke execute on function public.reopen_room(bigint) from public, anon;
grant execute on function public.reopen_room(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 12) ห้อง: ห้ามแก้ราคาระหว่างมีคนจอง (ยอดค่าจองล็อกจากราคานี้) · ขายต่อสัญญาไม่ต้องมีเงินประกันแล้ว
-- ---------------------------------------------------------------------
create or replace function public.guard_room_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.post_id is distinct from old.post_id then raise exception 'ย้ายห้องข้ามโพสต์ไม่ได้'; end if;
    if (new.month_price is distinct from old.month_price or new.deposit is distinct from old.deposit
        or new.ask_price is distinct from old.ask_price or new.term_price is distinct from old.term_price)
       and exists (select 1 from public.requests where room_id = old.id and status in ('wait', 'stpay', 'open')) then
      raise exception 'แก้ราคาไม่ได้ระหว่างมีผู้จองห้องนี้';
    end if;
    if new.status is distinct from old.status then raise exception 'เปลี่ยนสถานะห้องผ่านปุ่มในหน้าจัดการประกาศเท่านั้น'; end if;
  end if;
  return new;
end $$;

create or replace function public.guard_room_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select kind from public.posts where id = new.post_id) = 'resale' then
    if new.ask_price is null or new.ask_price < 1 then raise exception 'กรุณาระบุมูลค่าสัญญา / ราคาขายต่อ'; end if;
    if (select count(*) from public.rooms where post_id = new.post_id) >= 1 then
      raise exception 'ประกาศขายต่อสัญญามีได้ 1 ห้อง';
    end if;
  end if;
  new.status := 'available';
  return new;
end $$;
revoke execute on function public.guard_room_update() from public, anon, authenticated;
revoke execute on function public.guard_room_insert() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 13) ตั้งค่าระบบ (แอดมิน)
-- ---------------------------------------------------------------------
create or replace function public.admin_update_settings(p jsonb)
returns public.app_settings language plpgsql security definer set search_path = '' as $$
declare o public.app_settings; n public.app_settings;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select * into o from public.app_settings limit 1;
  begin
    update public.app_settings set
      booking_rate = coalesce((p ->> 'booking_rate')::numeric, booking_rate),
      booking_pay_min = coalesce((p ->> 'booking_pay_min')::int, booking_pay_min),
      max_active_requests = coalesce((p ->> 'max_active_requests')::int, max_active_requests),
      rerequest_cooldown_h = coalesce((p ->> 'rerequest_cooldown_h')::numeric, rerequest_cooldown_h)
    where id = true
    returning * into n;
  exception
    when check_violation then raise exception 'ค่าที่ใส่เกินกรอบที่อนุญาต (ค่าจอง 0.1–20%%, เวลาชำระ 5–1,440 นาที, จองค้างพร้อมกัน 1–10 ห้อง, จองซ้ำ 0–168 ชม.)';
    when invalid_text_representation then raise exception 'กรุณาใส่ตัวเลขให้ถูกต้อง';
  end;
  perform public.log_admin('settings_update', 'app_settings', jsonb_build_object('old', to_jsonb(o), 'new', to_jsonb(n)));
  return n;
end $$;
revoke execute on function public.admin_update_settings(jsonb) from public, anon;
grant execute on function public.admin_update_settings(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 14) แจ้งเตือน LINE: ส่งตอน "ชำระค่าจองแล้ว" (ไม่ใช่ตอนกดจอง) ให้เจ้าของหอติดต่อผู้จองกลับ
-- ---------------------------------------------------------------------
drop trigger if exists requests_notify_line on public.requests;
create or replace function public.notify_owner_line()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'open' or old.status = 'open' then return new; end if;
  begin
    perform net.http_post(
      url := 'https://nlzxexjbkdphovlnnwso.supabase.co/functions/v1/line',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-line-key', (select decrypted_secret from vault.decrypted_secrets where name = 'line_notify_key')),
      body := jsonb_build_object('action', 'notify_request', 'request_id', new.id),
      timeout_milliseconds := 10000);
  exception when others then null;
  end;
  return new;
end $$;
revoke execute on function public.notify_owner_line() from public, anon, authenticated;
create trigger requests_notify_line after update of status on public.requests
  for each row execute function public.notify_owner_line();

-- ---------------------------------------------------------------------
-- 15) ภาพรวมแอดมิน: รายได้ค่าจอง (+ รายได้แบบเก่าย้อนหลัง) และขั้นตอนการจอง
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
      from public.payments where status = 'approved'),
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
                     where p2.kind = 'rent' and p2.status = 'active' and not p2.admin_hidden and r2.status = 'available'))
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
                      where status = 'approved' and (reviewed_at at time zone 'Asia/Bangkok')::date = g.day::date),
          'requests', (select count(*) from public.requests where (created_at at time zone 'Asia/Bangkok')::date = g.day::date),
          'users', (select count(*) from public.profiles where (created_at at time zone 'Asia/Bangkok')::date = g.day::date)
        ) order by g.day)
      from generate_series((since at time zone 'Asia/Bangkok')::date, (now() at time zone 'Asia/Bangkok')::date, interval '1 day') as g(day))
  ) into r;
  return r;
end $$;
revoke execute on function public.admin_dashboard(int) from public, anon;
grant execute on function public.admin_dashboard(int) to authenticated;

-- ---------------------------------------------------------------------
-- 16) ห้องที่มีผู้ชำระค่าจองแล้ว (ให้หน้าเว็บแสดง "มีผู้จองแล้ว" โดยไม่เปิดเผยว่าใครจอง)
-- ---------------------------------------------------------------------
create or replace function public.booked_room_ids()
returns setof bigint language sql stable security definer set search_path = '' as $$
  select room_id from public.requests where status = 'open';
$$;
revoke execute on function public.booked_room_ids() from public;
grant execute on function public.booked_room_ids() to anon, authenticated;
