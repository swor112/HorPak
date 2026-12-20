-- ขอเงินคืน: ต้องเลือกเหตุผล (10 ข้อ + อื่นๆ) · เลือก "อื่นๆ" ต้องพิมพ์เหตุผลเอง
--   disputes.refund_reason เก็บ key ของเหตุผล (ป้ายไทย/อังกฤษอยู่ที่ REFUND_REASONS ใน lib/moderation.ts ต้องตรงกัน)
--   เหตุผล "อื่นๆ" ที่ผู้ใช้พิมพ์ + รายละเอียดเพิ่มเติม อยู่ใน disputes.detail เหมือนเดิม
--   เรื่องอื่นที่ไม่ใช่ขอเงินคืน: ไม่มีเหตุผล (null) และยังต้องเล่ารายละเอียดเหมือนเดิม
--   เรื่องที่แจ้งไว้ก่อนหน้านี้: refund_reason = null (แสดงเป็น "ไม่ได้ระบุ")
alter table public.disputes add column if not exists refund_reason text;
alter table public.disputes drop constraint if exists disputes_refund_reason_check;
alter table public.disputes add constraint disputes_refund_reason_check check (refund_reason is null or refund_reason in (
  'room_taken', 'no_contact_owner', 'not_as_listed', 'price_mismatch', 'fee_not_deducted',
  'found_other', 'plan_changed', 'wrong_room', 'pay_mistake', 'suspect_scam', 'other'));
alter table public.disputes drop constraint if exists disputes_refund_reason_kind;
alter table public.disputes add constraint disputes_refund_reason_kind check (refund_reason is null or kind = 'refund');

-- เดิมรับ 3 ค่า: ลบทิ้งเพื่อไม่ให้ขอเงินคืนผ่าน API โดยไม่ใส่เหตุผลได้
drop function if exists public.open_dispute(bigint, text, text);

create or replace function public.open_dispute(p_payment_id bigint, p_kind text, p_detail text, p_reason text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); pay public.payments; did bigint; reason text := nullif(trim(p_reason), ''); body text := coalesce(trim(p_detail), '');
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
