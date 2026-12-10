-- ไฟล์ยืนยันตัวตนไม่เกิน 2 MB (หน้าเว็บย่อรูปให้ก่อนอัปโหลด) ลดพื้นที่เก็บ
update storage.buckets set file_size_limit = 2097152 where id = 'id-verification';
