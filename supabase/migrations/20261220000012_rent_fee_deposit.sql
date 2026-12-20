-- หอให้เช่า: ค่าจอง = booking_rate × เงินประกัน (เดิมคิดจากค่าห้องต่อเดือน) · บ้านเช่า = เงินประกันเหมือนเดิม
--   ขายต่อสัญญาคงเดิม = มูลค่าสัญญา (ราคาขายต่อ) เช่น ขาย 2,500 ได้เงินประกันต่อ 3,000 → 3% ของ 2,500 = 75 บาท
--   ต้องตรงกับ bookingBase() ใน lib/fees.ts และ lib/db.ts
--   create_request ล็อกยอดไว้ใน requests.student_fee ตอนจอง คำขอที่มีอยู่แล้วจึงไม่เปลี่ยนยอด
--   ห้องที่เงินประกัน = 0 จะได้ค่าจองขั้นต่ำ 1 บาท · ฟอร์มลงประกาศ/แก้ไขบังคับเงินประกัน > 0 สำหรับหอและบ้านเช่า
create or replace function public.booking_base_price(p public.posts, r public.rooms)
returns int language sql immutable set search_path = '' as $$
  select case p.kind
    when 'resale' then coalesce(r.ask_price, r.month_price)
    else r.deposit end;
$$;
revoke execute on function public.booking_base_price(public.posts, public.rooms) from public, anon, authenticated;
