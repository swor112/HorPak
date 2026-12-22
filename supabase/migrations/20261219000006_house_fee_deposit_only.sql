-- บ้านเช่า: ค่าจอง = booking_rate × เงินประกัน (ไม่รวมค่าเช่า) · หอให้เช่า/ขายต่อสัญญาคงเดิม
--   ต้องตรงกับ bookingBase() ใน lib/fees.ts และ lib/db.ts
--   create_request ล็อกยอดไว้ใน requests.student_fee ตอนจอง คำขอที่มีอยู่แล้วจึงไม่เปลี่ยนยอด
--   บ้านที่เงินประกัน = 0 จะได้ค่าจองขั้นต่ำ 1 บาท · ฟอร์มลงประกาศ/แก้ไขบังคับเงินประกัน > 0 สำหรับบ้านเช่าแล้ว
create or replace function public.booking_base_price(p public.posts, r public.rooms)
returns int language sql immutable set search_path = '' as $$
  select case p.kind
    when 'resale' then coalesce(r.ask_price, r.month_price)
    when 'house' then r.deposit
    else r.month_price end;
$$;
revoke execute on function public.booking_base_price(public.posts, public.rooms) from public, anon, authenticated;
