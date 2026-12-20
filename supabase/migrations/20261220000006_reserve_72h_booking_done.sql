-- =====================================================================
-- 1) ติดจองครบ 72 ชม. (เดิม 48) โดยไม่มีเรื่องขอคืนเงินค้าง → ห้องเป็น "เต็ม" เอง
--    แอดมินยังเปลี่ยนได้ที่หน้าแอดมิน (1–720 ชม.)
-- 2) สถานะการจองใหม่ 'done' = การจองสำเร็จ ผู้จองได้ห้องแล้ว
--    บั๊กเดิม: ห้อง "เต็ม" แล้ว (ระบบเปลี่ยนให้ หรือเจ้าของกด "ผู้จองเข้าพักแล้ว") การจองยังค้าง 'open'
--    พอเจ้าของเปิดห้องกลับเป็น "ว่าง" ภายหลัง (ผู้เช่าย้ายออก) ระบบไปยกเลิกการจองเดิมและเปิดเรื่องคืนเงินผู้จองเต็มจำนวน
--    ตอนนี้: ห้องที่ "เต็ม" อยู่ เปลี่ยนเป็นว่าง/ติดจอง → การจองเดิมปิดเป็น 'done' ไม่คืนเงิน
--    (ผู้จองที่ไม่ได้ห้องจริง ยังขอคืนเงินเองได้ภายใน 60 วันหลังชำระ)
-- =====================================================================

alter table public.app_settings alter column reserve_hold_h set default 72;
update public.app_settings set reserve_hold_h = 72 where reserve_hold_h = 48;

alter table public.requests drop constraint if exists requests_status_check;
alter table public.requests add constraint requests_status_check
  check (status in ('wait', 'stpay', 'open', 'done', 'expired', 'cancelled'));

create or replace function public.set_room_status(p_room_id bigint, p_status text, p_refund boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare ro public.rooms;
begin
  if coalesce(p_status, '') not in ('available', 'reserved', 'rented') then raise exception 'สถานะห้องไม่ถูกต้อง'; end if;
  select r.* into ro from public.rooms r join public.posts po on po.id = r.post_id
  where r.id = p_room_id and (po.owner_id = auth.uid() or public.is_admin()) for update of r;
  if not found then raise exception 'ไม่พบห้องของคุณ'; end if;

  if ro.status = 'rented' and p_status <> 'rented' then
    -- ห้องเต็มอยู่ = การจองเดิมสำเร็จแล้ว (ผู้จองได้ห้อง) เปิดรอบใหม่โดยไม่คืนเงินผู้จองเดิม
    update public.requests set status = 'done', updated_at = now() where room_id = p_room_id and status = 'open';
  elsif p_status = 'available' or (p_status = 'rented' and coalesce(p_refund, false)) then
    perform public.cancel_paid_booking(p_room_id,
      case when p_status = 'rented' then 'เจ้าของหอแจ้งว่าห้อง ' || ro.room_no || ' ที่คุณจองเต็มแล้ว'
           else 'เจ้าของหอยกเลิกการจองห้อง ' || ro.room_no end);
  end if;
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
