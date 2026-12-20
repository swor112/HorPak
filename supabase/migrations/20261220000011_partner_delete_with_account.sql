-- ลบข้อมูลพาร์ทเนอร์บริการเสริมพร้อมบัญชีเจ้าของ
-- เดิม owner_id เป็น on delete set null → ลบบัญชีแล้วเบอร์/LINE ของพาร์ทเนอร์ยังค้างในฐานข้อมูลตลอดไป
-- ขัดกับนโยบายความเป็นส่วนตัว ข้อ 13 ("ลบภายใน 30 วันหลังเลิกเป็นพาร์ทเนอร์")
-- พาร์ทเนอร์ที่แอดมินเพิ่มเอง (owner_id = null) ไม่ได้รับผลกระทบ
alter table public.service_partners drop constraint if exists service_partners_owner_id_fkey;
alter table public.service_partners
  add constraint service_partners_owner_id_fkey foreign key (owner_id) references public.profiles (id) on delete cascade;
