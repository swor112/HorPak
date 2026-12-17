-- =====================================================================
-- อัปโหลดได้เฉพาะไฟล์รูป
-- ชั้นที่ 1 (มีอยู่แล้ว): bucket รับเฉพาะ content-type รูป (JPEG/PNG/WebP, บัตรรับ PDF เพิ่ม) และจำกัดขนาด
-- ชั้นที่ 2 (ใหม่): ชื่อไฟล์ต้องลงท้ายด้วยนามสกุลรูปเท่านั้น และเป็นตัวอักษรปลอดภัย
--   กันการตั้งชื่อ .html / .svg / .exe หรือชื่อแปลกๆ แม้จะยิง API ตรงไม่ผ่านหน้าเว็บ
-- หน้าเว็บตรวจหัวไฟล์ (magic bytes) และวาดรูปใหม่เป็น JPEG ก่อนอัปโหลดทุกครั้ง
-- ฟังก์ชัน slip ตรวจหัวไฟล์ซ้ำฝั่งเซิร์ฟเวอร์ ไฟล์ที่ไม่ใช่รูปจะถูกลบทิ้ง
-- =====================================================================

drop policy "storage: upload own folder" on storage.objects;
create policy "storage: upload own folder" on storage.objects for insert to authenticated
  with check (
    not (select public.is_banned())
    and name !~ '\.\.'
    and (case when bucket_id = 'id-verification'
           then name ~ '^[0-9a-f-]+/[A-Za-z0-9_-]+\.(jpe?g|png|webp|pdf)$'
           else name ~ '^[0-9a-f-]+/[A-Za-z0-9_-]+\.(jpe?g|png|webp)$' end)
    and (
      (bucket_id = 'room-photos' and (select public.is_admin()))
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and (
          (bucket_id = 'room-photos' and (select public.is_verified()) and public.storage_quota_ok('room-photos'))
          or (bucket_id = 'id-verification' and public.storage_quota_ok('id-verification'))
          or (bucket_id = 'slips' and public.storage_quota_ok('slips'))
        ))));

-- ตรวจซ้ำว่า bucket ยังรับเฉพาะชนิดรูป (ห้าม SVG เพราะฝังสคริปต์ได้)
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  where id in ('room-photos', 'slips', 'site-assets');
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  where id = 'id-verification';
