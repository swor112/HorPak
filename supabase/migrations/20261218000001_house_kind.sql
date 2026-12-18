-- เพิ่มประเภทประกาศ "บ้านเช่า" (house) สำคัญเท่าหอให้เช่า
-- เจ้าของบ้านลงประกาศเหมือนเจ้าของหอ: 1 ประกาศมีได้หลายหลัง ไม่ต้องแนบสัญญา ค่าจองคิดจากค่าเช่าต่อเดือน
-- (ฟังก์ชันค่าจองใช้ `case when kind = 'resale' ... else month_price` อยู่แล้ว บ้านเช่าจึงคิดแบบหอให้เช่าโดยอัตโนมัติ)
-- การยืนยันตัวตนของเจ้าของบ้านใช้ประเภท 'rent' (เจ้าของ) เหมือนเจ้าของหอ ไม่ต้องแก้ verifications

alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('rent', 'house', 'resale'));

-- ขายต่อสัญญาต้องมีวันสิ้นสุดสัญญาและความยินยอมจากหอ · หอให้เช่าและบ้านเช่าไม่ต้อง
alter table public.posts drop constraint if exists posts_check;
alter table public.posts add constraint posts_check check (kind in ('rent', 'house') or (contract_end is not null and dorm_consent));
