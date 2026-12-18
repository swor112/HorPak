-- ฐานคิดค่าจองใหม่ตามที่เจ้าของเว็บกำหนด (booking_rate ค่าเริ่ม 3% · ปัดเป็นบาท ขั้นต่ำ 1 บาท คงเดิมใน create_request)
--   หอให้เช่า (rent)     = เงินประกัน (rooms.deposit) · ถ้าไม่เก็บประกัน (0) ใช้ค่าห้องต่อเดือนแทน กันค่าจองเหลือ 1 บาท
--   ขายต่อสัญญา (resale) = ราคาขายต่อสัญญา (ask_price) ไม่ใช่เงินประกัน · ถ้าว่างใช้ค่าห้องต่อเดือน (เหมือนเดิม)
--   บ้านเช่า (house)     = เงินประกันอย่างเดียว ไม่รวมค่าเช่าเดือนแรกแล้ว · ถ้าประกันเป็น 0 ใช้ค่าเช่าต่อเดือนแทน
-- ต้องตรงกับ bookingBase() ใน lib/fees.ts (lib/db.ts เรียกใช้ตัวเดียวกัน)
-- ที่คำนวณค่าจองในฐานข้อมูลมีจุดเดียวคือ create_request (20261130000003) ซึ่งเรียกฟังก์ชันนี้อยู่แล้ว จึงไม่ต้องแก้ create_request
-- คำขอเดิม: ยอดถูกล็อกไว้ใน requests.student_fee ตอนจอง ไฟล์นี้ไม่แตะตาราง requests ยอดเดิมจึงไม่เปลี่ยน
-- guard_room_update (20261130000003) ห้ามแก้ deposit/month_price/ask_price ระหว่างมีผู้จองทุกประเภทประกาศอยู่แล้ว
--   (ไม่ได้แยกตาม kind) หอให้เช่าที่ใช้ deposit เป็นฐานจึงได้รับการคุ้มครองด้วย ไม่ต้องแก้

create or replace function public.booking_base_price(p public.posts, r public.rooms)
returns int language sql immutable set search_path = '' as $$
  select case p.kind
    when 'resale' then coalesce(r.ask_price, r.month_price)
    else case when r.deposit > 0 then r.deposit else r.month_price end
  end;
$$;
revoke execute on function public.booking_base_price(public.posts, public.rooms) from public, anon, authenticated;
