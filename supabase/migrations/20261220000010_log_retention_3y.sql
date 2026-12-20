-- =====================================================================
-- ขยายระยะเวลาเก็บเป็น 3 ปี (นโยบายความเป็นส่วนตัว ฉบับที่ 7 ข้อ 13):
-- ประวัติการแก้ไขข้อมูล (profile_changes) · บันทึกการเปิดดูไฟล์ของแอดมิน (file_access_log)
-- · ประวัติสถานะห้อง (room_status_log) · แทนค่า 1 ปีใน 20261220000009
-- =====================================================================
select cron.unschedule('horpak-security-cleanup');
select cron.schedule('horpak-security-cleanup', '23 3 * * *',
  $$delete from public.rate_limits where expires_at < now();
    delete from public.security_events where at < now() - interval '180 days';
    delete from public.profile_changes where at < now() - interval '3 years';
    delete from public.file_access_log where at < now() - interval '3 years';
    delete from public.room_status_log where changed_at < now() - interval '3 years'$$);
