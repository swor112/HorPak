-- หมวดบริการเสริมใหม่: ช่างซ่อมรถจักรยานยนต์นอกสถานที่ (ช่างไปซ่อมให้ถึงที่)
insert into public.service_categories (key, th, en, sub_th, sub_en, icon, sort) values
  ('moto_repair', 'ช่างซ่อมรถจักรยานยนต์นอกสถานที่', 'On-site motorcycle repair', 'รถเสีย ยางรั่ว สตาร์ทไม่ติด ช่างไปซ่อมให้ถึงที่', 'Breakdown, flat tyre or won''t start: a mechanic comes to you', 'wrench', 40)
on conflict (key) do nothing;
