-- =====================================================================
-- คืนค่าจอง: ลูกค้าเป็นคนกดขอคืนเงินเองทุกกรณี + ขอคืนได้ภายในเวลาติดจอง (reserve_hold_h ชม. ค่าเริ่มต้น 72)
--
-- 1) ระบบไม่เปิดเรื่องคืนเงินให้เองแล้ว (เดิมเปิดให้เองใน 3 กรณี) แค่ส่งข้อความแจ้งลูกค้าให้กดขอคืนเงิน
--    - เจ้าของยกเลิกการจอง / เปิดห้องว่าง ระหว่างติดจอง      (cancel_paid_booking)
--    - เจ้าของกด "เต็ม · ลูกค้าไม่ได้ห้อง"                    (cancel_paid_booking)
--    - เงินค่าจองเข้าแต่ห้องไม่ว่างแล้ว / หมดเวลาล็อก           (booking_confirm)
-- 2) open_dispute แบบ refund ของค่าจอง:
--    - การจองที่ติดจองอยู่หรือสำเร็จแล้ว (open / done): ขอคืนได้ภายใน reserve_hold_h ชม. หลังชำระ
--      เลยกำหนด = ถือว่าตกลงเช่า (ตรงกับที่หน้าจองแจ้งลูกค้าไว้ และตรงกับเวลาที่ห้องเปลี่ยนเป็น "เต็ม")
--    - การจองที่ถูกยกเลิก หรือห้องไม่ว่างตอนเงินเข้า: ลูกค้าไม่ได้ห้อง ขอคืนได้ตามเดิม (60 วัน)
--    - หัวข้ออื่น (ติดต่อไม่ได้ / สงสัยโกง / ข้อมูลไม่ตรง / อื่นๆ) แจ้งได้ 60 วันเหมือนเดิม ทีมงานพิจารณา
-- =====================================================================

create or replace function public.cancel_paid_booking(p_room_id bigint, p_why text)
returns int language plpgsql security definer set search_path = '' as $$
declare rq record; n int := 0;
begin
  for rq in select r.id, r.student_id, r.student_fee from public.requests r where r.room_id = p_room_id and r.status = 'open' for update loop
    update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now() where id = rq.id;
    insert into public.support_messages (user_id, from_admin, body, read_by_admin)
    values (rq.student_id, true, p_why || ' · กดขอคืนค่าจอง ' || coalesce(rq.student_fee, 0)
      || ' บาทเต็มจำนวนได้ที่หน้า "การจองของฉัน" ปุ่ม "ขอคืนเงิน / แจ้งปัญหา" (เลือกเหตุผล "ห้องเต็ม/ไม่ว่างแล้ว")', true);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.cancel_paid_booking(bigint, text) from public, anon, authenticated;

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

  -- ห้องไม่ว่างแล้ว: แจ้งลูกค้าให้กดขอคืนเงินเอง (ระบบไม่เปิดเรื่องให้)
  if pay.payer_id is not null then
    insert into public.support_messages (user_id, from_admin, body, read_by_admin)
    values (pay.payer_id, true, 'ได้รับค่าจอง ' || pay.amount || ' บาทแล้ว แต่ห้องนี้ไม่ว่างแล้ว · กดขอคืนเงินเต็มจำนวนได้ที่หน้า "การจองของฉัน" ปุ่ม "ขอคืนเงิน / แจ้งปัญหา" (เลือกเหตุผล "ห้องเต็ม/ไม่ว่างแล้ว")', true);
  end if;
  return 'refund';
end $$;
revoke execute on function public.booking_confirm(bigint) from public, anon, authenticated;

-- เนื้อเดิมจาก 20261220000004 · เพิ่มกำหนดเวลาขอคืนค่าจอง
create or replace function public.open_dispute(p_payment_id bigint, p_kind text, p_detail text, p_reason text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); pay public.payments; did bigint; reason text := nullif(trim(p_reason), ''); body text := coalesce(trim(p_detail), '');
  req_status text; hold numeric;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อน'; end if;
  select * into pay from public.payments where id = p_payment_id and payer_id = uid;
  if not found then raise exception 'ไม่พบรายการชำระนี้ในบัญชีของคุณ'; end if;
  if pay.status <> 'approved' then raise exception 'แจ้งได้เฉพาะรายการที่ชำระสำเร็จแล้ว'; end if;
  if pay.reviewed_at < now() - interval '60 days' then raise exception 'แจ้งได้ภายใน 60 วันหลังชำระ เกินแล้วติดต่อทีมงานทางข้อความ'; end if;
  if coalesce(p_kind, '') not in ('refund', 'no_contact', 'scam', 'wrong_info', 'other') then raise exception 'เลือกหัวข้อก่อน'; end if;
  if p_kind = 'refund' then
    if reason is null then raise exception 'เลือกเหตุผลที่ขอเงินคืนก่อน'; end if;
    if reason not in ('room_taken', 'no_contact_owner', 'not_as_listed', 'price_mismatch', 'fee_not_deducted',
                      'found_other', 'plan_changed', 'wrong_room', 'pay_mistake', 'suspect_scam', 'other') then
      raise exception 'เหตุผลที่ขอเงินคืนไม่ถูกต้อง'; end if;
    if reason = 'other' and body = '' then raise exception 'เลือก "อื่นๆ" ต้องพิมพ์เหตุผลที่ขอเงินคืน'; end if;
    -- ค่าจองที่ได้ห้อง (ติดจอง / สำเร็จ): ขอคืนได้ภายในเวลาติดจองเท่านั้น
    if pay.kind = 'booking_fee' then
      select status into req_status from public.requests where id = pay.request_id;
      hold := coalesce((select reserve_hold_h from public.app_settings limit 1), 72);
      if req_status in ('open', 'done') and coalesce(pay.reviewed_at, pay.created_at) < now() - make_interval(secs => hold * 3600) then
        raise exception 'ขอคืนค่าจองได้ภายใน % ชม. หลังชำระ เลยกำหนดแล้ว ระบบถือว่าตกลงเช่า · มีปัญหาอื่น เลือกหัวข้ออื่นแจ้งทีมงานได้', trim(to_char(hold, 'FM999990.##'));
      end if;
    end if;
    -- เหตุผลจากรายการพอแล้ว รายละเอียดเพิ่มเติมไม่บังคับ (detail ห้ามว่าง จึงใส่ขีดไว้)
    if body = '' then body := '-'; end if;
  else
    reason := null;
    if body = '' then raise exception 'เล่ารายละเอียดให้ทีมงานฟังก่อน'; end if;
  end if;
  if exists (select 1 from public.disputes where payment_id = p_payment_id and status in ('open', 'investigating')) then
    raise exception 'รายการนี้มีเรื่องที่ทีมงานกำลังดูอยู่แล้ว'; end if;
  if (select count(*) from public.disputes where opened_by = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'วันนี้แจ้งเรื่องครบ 5 ครั้งแล้ว'; end if;
  insert into public.disputes (payment_id, opened_by, kind, detail, refund_reason) values (p_payment_id, uid, p_kind, left(body, 2000), reason)
  returning id into did;
  return did;
end $$;
revoke execute on function public.open_dispute(bigint, text, text, text) from public, anon;
grant execute on function public.open_dispute(bigint, text, text, text) to authenticated;
