-- =====================================================================
-- สถานะห้อง 3 แบบ: ว่าง (available) · ติดจอง (reserved) · เต็ม (rented)
--
-- * ผู้จองชำระค่าจองแล้ว → ห้องเป็น "ติดจอง" ทันที และผู้จองเห็นเบอร์/LINE ของเจ้าของโพสต์เลย
-- * ติดจองครบ reserve_hold_h ชม. (ค่าเริ่มต้น 48) โดยไม่มีเรื่องขอคืนเงินค้าง → ระบบเปลี่ยนเป็น "เต็ม" เอง
-- * เจ้าของโพสต์ตั้งสถานะเองได้ทุกเมื่อผ่าน set_room_status()
--     - "เต็ม" แบบผู้จองเข้าพัก: การจองยังอยู่ (สำเร็จ)
--     - "เต็ม" แบบผู้จองไม่ได้ห้อง หรือ "ว่าง": ยกเลิกการจอง + เปิดเรื่องคืนเงินเต็มจำนวน + แจ้งผู้จอง
-- * แอดมินคืนเงินแล้ว (ข้อพิพาท refunded) ขณะห้องยังติดจองจากการจองนั้น → ห้องกลับเป็น "ว่าง"
-- =====================================================================

alter table public.rooms drop constraint if exists rooms_status_check;
alter table public.rooms add constraint rooms_status_check check (status in ('available', 'reserved', 'rented'));
alter table public.rooms add column if not exists reserved_at timestamptz;

alter table public.app_settings add column if not exists reserve_hold_h numeric not null default 48;
alter table public.app_settings add constraint app_settings_reserve_hold check (reserve_hold_h between 1 and 720);

-- การจองที่ชำระแล้วก่อนหน้านี้: ห้องเป็น "ติดจอง" นับเวลาจากตอนชำระ
update public.rooms ro set status = 'reserved', reserved_at = rq.updated_at
from public.requests rq where rq.room_id = ro.id and rq.status = 'open' and ro.status = 'available';

-- ---------------------------------------------------------------------
-- ยกเลิกการจองที่ชำระแล้วของห้อง + เปิดเรื่องคืนเงินเต็มจำนวน + แจ้งผู้จอง (ใช้ภายใน)
-- ---------------------------------------------------------------------
create or replace function public.cancel_paid_booking(p_room_id bigint, p_why text)
returns int language plpgsql security definer set search_path = '' as $$
declare rq record; n int := 0;
begin
  for rq in select r.id, r.student_id, r.student_fee from public.requests r where r.room_id = p_room_id and r.status = 'open' for update loop
    update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now() where id = rq.id;
    insert into public.disputes (payment_id, opened_by, kind, detail)
    select pa.id, pa.payer_id, 'refund', 'ระบบเปิดให้อัตโนมัติ: ' || p_why || ' คืนค่าจองเต็มจำนวน ' || pa.amount || ' บาท'
    from public.payments pa
    where pa.request_id = rq.id and pa.kind = 'booking_fee' and pa.status = 'approved' and pa.refunded_amount < pa.amount
      and not exists (select 1 from public.disputes d where d.payment_id = pa.id and d.status in ('open', 'investigating'));
    insert into public.support_messages (user_id, from_admin, body, read_by_admin)
    values (rq.student_id, true, p_why || ' ทีมงานจะโอนค่าจอง ' || coalesce(rq.student_fee, 0) || ' บาทคืนให้เต็มจำนวนโดยเร็ว', true);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.cancel_paid_booking(bigint, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- เจ้าของโพสต์ (หรือแอดมิน) ตั้งสถานะห้องเอง
--   p_refund = true ใช้กับ "เต็ม" เมื่อผู้จองไม่ได้ห้อง (ห้องเต็มจากที่อื่น) → คืนเงินผู้จอง
--   ตั้ง "ว่าง" ระหว่างมีผู้จองที่ชำระแล้ว → คืนเงินผู้จองเสมอ
-- ---------------------------------------------------------------------
create or replace function public.set_room_status(p_room_id bigint, p_status text, p_refund boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare ro public.rooms;
begin
  if p_status not in ('available', 'reserved', 'rented') then raise exception 'สถานะห้องไม่ถูกต้อง'; end if;
  select r.* into ro from public.rooms r join public.posts po on po.id = r.post_id
  where r.id = p_room_id and (po.owner_id = auth.uid() or public.is_admin()) for update of r;
  if not found then raise exception 'ไม่พบห้องของคุณ'; end if;

  if p_status = 'available' or (p_status = 'rented' and p_refund) then
    perform public.cancel_paid_booking(p_room_id,
      case when p_status = 'rented' then 'เจ้าของหอแจ้งว่าห้อง ' || ro.room_no || ' ที่คุณจองเต็มแล้ว'
           else 'เจ้าของหอยกเลิกการจองห้อง ' || ro.room_no end);
  end if;
  -- คนที่กำลังชำระค่าจองอยู่: ห้องไม่ว่างแล้ว ปลดล็อก (ถ้าโอนมาทีหลัง ระบบคืนเงินให้เอง)
  if p_status <> 'available' then
    update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now()
    where room_id = p_room_id and status in ('wait', 'stpay');
  end if;
  update public.rooms set status = p_status,
    reserved_at = case when p_status = 'reserved' then case when ro.status = 'reserved' then ro.reserved_at else now() end end
  where id = p_room_id;
end $$;
revoke execute on function public.set_room_status(bigint, text, boolean) from public, anon;
grant execute on function public.set_room_status(bigint, text, boolean) to authenticated;

-- ปุ่มเดิมแทนด้วย set_room_status แล้ว
drop function if exists public.reopen_room(bigint);
drop function if exists public.mark_room_rented(bigint);

-- ---------------------------------------------------------------------
-- ยืนยันการจองเมื่อเงินเข้า: ห้องเป็น "ติดจอง"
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
  select * into ro from public.rooms where id = req.room_id for update;
  select * into po from public.posts where id = ro.post_id;
  select exists (select 1 from public.requests where room_id = req.room_id and id <> req.id and status in ('wait', 'stpay', 'open')) into busy;

  if ro.status = 'available' and po.status = 'active' and not po.admin_hidden and not busy
     and (req.status = 'stpay' or (req.status = 'expired' and req.expire_reason = 'student')) then
    update public.requests set status = 'open', expire_reason = null, updated_at = now(),
      discount_code = coalesce(discount_code, 'HS' || id || upper(substr(md5(random()::text), 1, 4)))
    where id = req.id;
    update public.rooms set status = 'reserved', reserved_at = now() where id = ro.id;
    return 'open';
  end if;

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
-- ข้อมูลติดต่อหลังชำระค่าจอง: ผู้จองเห็นเบอร์/LINE เจ้าของโพสต์ · เจ้าของโพสต์เห็นเบอร์/LINE ผู้จอง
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
    return query select p.poster_name, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = p.owner_id;
  elsif auth.uid() = p.owner_id or public.is_admin() then
    return query select req.nickname, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = req.student_id;
  else
    raise exception 'ไม่มีสิทธิ์';
  end if;
end $$;
revoke execute on function public.get_request_contact(bigint) from public, anon;
grant execute on function public.get_request_contact(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- ตัวตรวจทุกนาที: หมดเวลาชำระค่าจอง + ติดจองครบเวลาแล้วเงียบ → ห้องเต็ม
-- ---------------------------------------------------------------------
create or replace function public.expire_due()
returns void language plpgsql security definer set search_path = '' as $$
declare s public.app_settings := public.settings();
begin
  update public.requests r set status = 'expired', expire_reason = 'student', updated_at = now()
  where r.status = 'stpay' and r.student_deadline <= now()
    and not exists (select 1 from public.payments pa where pa.status = 'pending' and pa.request_id = r.id
                    and pa.created_at <= r.student_deadline);

  update public.rooms ro set status = 'rented'
  where ro.status = 'reserved' and ro.reserved_at <= now() - make_interval(secs => s.reserve_hold_h * 3600)
    and not exists (select 1 from public.requests rq join public.payments pa on pa.request_id = rq.id
                    join public.disputes d on d.payment_id = pa.id
                    where rq.room_id = ro.id and rq.status = 'open' and d.status in ('open', 'investigating'));
end $$;
revoke execute on function public.expire_due() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- คืนเงินค่าจองแล้ว (แอดมินกด "คืนเงินแล้ว") ขณะห้องยังติดจองจากการจองนั้น → ยกเลิกการจอง ห้องกลับเป็นว่าง
-- ---------------------------------------------------------------------
create or replace function public.on_dispute_refunded()
returns trigger language plpgsql security definer set search_path = '' as $$
declare rq public.requests;
begin
  select r.* into rq from public.payments pa join public.requests r on r.id = pa.request_id
  where pa.id = new.payment_id and pa.kind = 'booking_fee' and r.status = 'open';
  if not found then return new; end if;
  update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now() where id = rq.id;
  update public.rooms set status = 'available', reserved_at = null where id = rq.room_id and status = 'reserved';
  return new;
end $$;
revoke execute on function public.on_dispute_refunded() from public, anon, authenticated;
drop trigger if exists disputes_refunded on public.disputes;
create trigger disputes_refunded after update of status on public.disputes
  for each row when (new.status = 'refunded' and old.status is distinct from 'refunded')
  execute function public.on_dispute_refunded();

-- ---------------------------------------------------------------------
-- ตั้งค่าระบบ: เพิ่มเวลาติดจองก่อนเปลี่ยนเป็นเต็ม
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
      reserve_hold_h = coalesce((p ->> 'reserve_hold_h')::numeric, reserve_hold_h),
      max_active_requests = coalesce((p ->> 'max_active_requests')::int, max_active_requests),
      rerequest_cooldown_h = coalesce((p ->> 'rerequest_cooldown_h')::numeric, rerequest_cooldown_h)
    where id = true
    returning * into n;
  exception
    when check_violation then raise exception 'ค่าที่ใส่เกินกรอบที่อนุญาต (ค่าจอง 0.1–20%%, เวลาชำระ 5–1,440 นาที, ติดจอง 1–720 ชม., จองค้างพร้อมกัน 1–10 ห้อง, จองซ้ำ 0–168 ชม.)';
    when invalid_text_representation then raise exception 'กรุณาใส่ตัวเลขให้ถูกต้อง';
  end;
  perform public.log_admin('settings_update', 'app_settings', jsonb_build_object('old', to_jsonb(o), 'new', to_jsonb(n)));
  return n;
end $$;
revoke execute on function public.admin_update_settings(jsonb) from public, anon;
grant execute on function public.admin_update_settings(jsonb) to authenticated;
