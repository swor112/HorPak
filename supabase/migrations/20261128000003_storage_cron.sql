-- =====================================================================
-- ที่เก็บไฟล์ + ตัวตรวจหมดเวลาอัตโนมัติ
-- ทุกไฟล์เก็บในโฟลเดอร์ชื่อ user id ของเจ้าของไฟล์: <user_id>/<ชื่อไฟล์>
-- =====================================================================

-- room-photos: รูปห้อง เปิดให้ทุกคนดูได้ · id-verification และ slips: ส่วนตัว
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('room-photos', 'room-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('id-verification', 'id-verification', false, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('slips', 'slips', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- อัปโหลดได้เฉพาะในโฟลเดอร์ของตัวเอง
create policy "storage: upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id in ('room-photos', 'id-verification', 'slips')
    and (storage.foldername(name))[1] = (select auth.uid())::text);

-- รูปบัตรและสลิป: เจ้าของไฟล์และแอดมินเท่านั้นที่เปิดดูได้
create policy "storage: private read own or admin" on storage.objects for select to authenticated
  using (bucket_id in ('id-verification', 'slips')
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));

-- ลบไฟล์: เจ้าของรูปห้องลบรูปตัวเองได้ · แอดมินลบรูปบัตรหลังตรวจ (PDPA)
create policy "storage: delete own photos or admin" on storage.objects for delete to authenticated
  using ((bucket_id = 'room-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
    or (bucket_id in ('id-verification', 'slips') and (select public.is_admin())));

-- ตรวจคำขอที่หมดเวลาทุก 1 นาที
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('horpak-expire-due', '* * * * *', 'select public.expire_due()');
