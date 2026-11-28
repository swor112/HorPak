-- เจ้าของรูปห้องต้องเห็นรายการไฟล์ในโฟลเดอร์ตัวเองได้ (จำเป็นสำหรับการลบ/จัดการรูป)
-- คนทั่วไปยังดูรูปห้องผ่าน public URL ได้ตามเดิม แต่ไม่สามารถไล่ดูรายชื่อไฟล์ของคนอื่น
create policy "storage: room photos owner list" on storage.objects for select to authenticated
  using (bucket_id = 'room-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
