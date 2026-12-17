-- =====================================================================
-- ข้อความช่วยเหลือ: แจ้งเตือนแอดมินเมื่อผู้ใช้ส่งข้อความถึงทีมงาน
--   * ข้อความจากทีมงาน (from_admin) → แจ้งผู้ใช้เหมือนเดิม (20261201000005)
--   * ข้อความจากผู้ใช้ → แจ้งแอดมินทุกคน "ครั้งเดียวต่อรอบที่ยังไม่อ่าน"
--     ถ้าห้องนั้นมีข้อความผู้ใช้ที่แอดมินยังไม่อ่านอยู่แล้ว ไม่แจ้งซ้ำ (กันกระดิ่งท่วมเมื่อผู้ใช้พิมพ์ทีละบรรทัด)
--     รอบใหม่เริ่มเมื่อแอดมินตอบ (admin_reply_support ตั้ง read_by_admin = true)
--   * ไม่ใส่เนื้อหาข้อความลงแจ้งเตือน: ข้อความช่วยเหลือมักมีเบอร์/เลขบัญชี/ชื่อจริง (PII)
--     และแถวแจ้งเตือนผูกกับบัญชีแอดมิน จึงไม่ถูกลบตามเมื่อผู้ใช้ลบบัญชี → ใช้แค่ชื่อเล่นให้แอดมินรู้ว่าใคร
--   * แอดมินที่ทดสอบส่งในฐานะผู้ใช้ ไม่ต้องแจ้งตัวเอง
-- =====================================================================
create or replace function public.notif_on_support()
returns trigger language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if new.from_admin then
    perform public.notify(new.user_id, 'admin', 'ข้อความจากทีมงาน', left(new.body, 200), '/support');
    return new;
  end if;
  if exists (select 1 from public.support_messages
             where user_id = new.user_id and not from_admin and not read_by_admin and id <> new.id) then
    return new;
  end if;
  select left(nullif(btrim(nickname), ''), 40) into who from public.profiles where id = new.user_id;
  perform public.notify(pr.id, 'system', 'มีข้อความช่วยเหลือใหม่',
    'จาก ' || coalesce(who, 'ผู้ใช้ที่ไม่ได้ตั้งชื่อ'), '/admin?tab=support')
  from public.profiles pr
  where pr.role = 'admin' and pr.banned_at is null and pr.id <> new.user_id;
  return new;
end $$;
revoke execute on function public.notif_on_support() from public, anon, authenticated;

-- trigger เดิม (20261201000005) ชี้ฟังก์ชันนี้อยู่แล้ว · สร้างใหม่แบบรันซ้ำได้ เผื่อฐานข้อมูลที่ยังไม่มี
drop trigger if exists support_notif on public.support_messages;
create trigger support_notif after insert on public.support_messages for each row execute function public.notif_on_support();
