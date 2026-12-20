-- =====================================================================
-- ระยะเวลาเก็บตามนโยบายความเป็นส่วนตัว ข้อ 13: ประวัติการแก้ไขข้อมูล (profile_changes)
-- บันทึกการเปิดดูไฟล์ของแอดมิน (file_access_log) และประวัติสถานะห้อง (room_status_log) เก็บ 1 ปี
-- ต่อท้ายงานล้างข้อมูลรายวันเดิม (horpak-security-cleanup)
-- =====================================================================
select cron.unschedule('horpak-security-cleanup');
select cron.schedule('horpak-security-cleanup', '23 3 * * *',
  $$delete from public.rate_limits where expires_at < now();
    delete from public.security_events where at < now() - interval '180 days';
    delete from public.profile_changes where at < now() - interval '1 year';
    delete from public.file_access_log where at < now() - interval '1 year';
    delete from public.room_status_log where changed_at < now() - interval '1 year'$$);
