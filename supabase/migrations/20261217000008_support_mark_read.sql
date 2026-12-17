-- =====================================================================
-- ข้อความช่วยเหลือ: แอดมินเปิดอ่านห้องแชต = นับว่าอ่านแล้ว
--   * เดิม read_by_admin เป็น true เฉพาะตอนแอดมินตอบ (admin_reply_support) → ป้าย "ยังไม่ได้อ่าน N"
--     และ badge แท็บ support ค้าง ทั้งที่แอดมินเปิดดูแล้วแต่ไม่จำเป็นต้องตอบ
--   * แตะเฉพาะข้อความของผู้ใช้ (not from_admin) ในห้องนั้น ที่ยังไม่อ่าน → คืนจำนวนแถวที่เปลี่ยน (เรียกซ้ำได้ 0)
--   * ไม่ log_admin: หน้าแชตเรียกทุกรอบ poll ถ้า log จะท่วม audit log ด้วยแถวที่ไม่มีความหมาย
--     และการ "อ่าน" ไม่เปลี่ยนข้อมูลของผู้ใช้/ไม่มีผลต่อสิทธิ์ใคร (เทียบกับ ban/hide ที่ต้อง log)
--   * ผลต่อ notif_on_support (20261217000007): เมื่ออ่านแล้ว ห้องไม่มีข้อความค้างอ่าน
--     ข้อความถัดไปของผู้ใช้จึงแจ้งแอดมินรอบใหม่ 1 ครั้ง (ตั้งใจ: ผู้ใช้ส่งใหม่หลังแอดมินอ่าน = เรื่องใหม่ที่ควรรู้)
--   * ขอบบน p_upto = id สูงสุดของข้อความที่หน้าจอแอดมินแสดงจริง → update เฉพาะ id <= p_upto
--     กันข้อความที่ผู้ใช้ส่งมาหลังจอโหลด (ยังไม่ขึ้นจอ) ถูกนับว่าอ่านแล้ว · p_upto null = ไม่แตะอะไร คืน 0
--     (support_messages.id เป็น bigint identity เรียงตามลำดับที่ insert)
--   * ข้อจำกัด: id แจกตอน insert ไม่ใช่ตอน commit ถ้า transaction ที่ได้ id ต่ำกว่า commit ช้ากว่า (ระดับ ms)
--     แถวนั้นอาจหลุด poll แบบ id > maxId แล้วถูก mark ในรอบถัดไป · ช่องแคบมาก และ load ทั้งห้องตอนแท็บกลับมาเก็บตกให้
-- =====================================================================
-- กันมี overload เดิม (uuid) ค้าง ถ้าเคยรันไฟล์รุ่นแรกในเครื่อง dev
drop function if exists public.admin_mark_support_read(uuid);
create or replace function public.admin_mark_support_read(p_user uuid, p_upto bigint)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_upto is null then return 0; end if;
  update public.support_messages set read_by_admin = true
  where user_id = p_user and not from_admin and not read_by_admin and id <= p_upto;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.admin_mark_support_read(uuid, bigint) from public, anon;
grant execute on function public.admin_mark_support_read(uuid, bigint) to authenticated;
