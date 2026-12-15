-- หน้าแรกดึง "ประกาศที่เปิดอยู่ ใหม่สุดก่อน" ทุกครั้ง · index เฉพาะประกาศที่เปิดอยู่ (partial) เล็กและเร็ว
-- ใช้กับ query: where status = 'active' and not admin_hidden order by created_at desc limit 500
create index if not exists posts_listing_idx on public.posts (created_at desc)
  where status = 'active' and not admin_hidden;
-- กรองตามประเภท/เพศหอบนหน้าแรก
create index if not exists posts_listing_kind_idx on public.posts (kind, gender)
  where status = 'active' and not admin_hidden;
