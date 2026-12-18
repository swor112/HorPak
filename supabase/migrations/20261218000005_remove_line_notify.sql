-- =====================================================================
-- เลิกใช้ระบบแจ้งเตือน LINE (เชื่อมบัญชี LINE / ส่งข้อความผ่าน Edge Function "line")
-- * ผู้ใช้ยังกรอก LINE ID (profiles.line_id) ได้เหมือนเดิม และ create_request(... p_line ...) ไม่เปลี่ยน
-- * ลบข้อมูล LINE ที่ไม่ใช้แล้ว (line_user_id / สถานะเพื่อน / ประวัติข้อความ) ตามหลัก PDPA เก็บเท่าที่จำเป็น
-- รันซ้ำได้: ทุกคำสั่งใช้ if exists / create or replace
-- =====================================================================

-- 1) เลิกยิง Edge Function "line" ตอนชำระค่าจอง
drop trigger if exists requests_notify_line on public.requests;
drop function if exists public.notify_owner_line();
drop function if exists public.line_key_ok(text);
drop function if exists public.unlink_line();

-- 2) guard ของ profiles: ตัดคอลัมน์ LINE ที่กำลังจะลบออก (ฐานจาก 20261130000001_google_line.sql ซึ่งเป็นตัวล่าสุด)
--    ต้องนิยามใหม่ก่อน drop column เพราะ plpgsql ไม่ตรวจการอ้างคอลัมน์ตอน drop แต่จะพังตอน update profiles
create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() and current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role
       or new.verify_status is distinct from old.verify_status
       or new.verified_name is distinct from old.verified_name
       or new.verify_reason is distinct from old.verify_reason
       or new.bill_until is distinct from old.bill_until
       or new.verify_code is distinct from old.verify_code
       or new.verify_code_at is distinct from old.verify_code_at
       or new.banned_at is distinct from old.banned_at
       or new.ban_reason is distinct from old.ban_reason
       or new.banned_by is distinct from old.banned_by
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at then
      raise exception 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;

-- 3) ลบข้อมูล LINE ที่ไม่ใช้แล้ว (unique index + check constraint ของ line_user_id หายไปพร้อมคอลัมน์)
alter table public.profiles drop constraint if exists profiles_line_user_id_fmt;
alter table public.profiles drop column if exists line_user_id;
alter table public.profiles drop column if exists line_linked_at;
alter table public.profiles drop column if exists line_friend;

drop table if exists public.line_messages;

-- 4) กุญแจที่ใช้เรียก Edge Function line จากฐานข้อมูล ไม่มีใครใช้แล้ว
do $$
begin
  if to_regclass('vault.secrets') is not null then
    delete from vault.secrets where name = 'line_notify_key';
  end if;
exception when insufficient_privilege then
  raise notice 'ลบ vault secret line_notify_key ไม่ได้ (สิทธิ์ไม่พอ) ให้ลบเองใน Dashboard > Vault';
end $$;
