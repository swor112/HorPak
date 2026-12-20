-- =====================================================================
-- นับบัญชีที่กำลังใช้งาน: เว็บส่งสัญญาณ (touch_activity) ทุก 2 นาทีตอนแท็บเปิดอยู่และเข้าสู่ระบบ
--   * เก็บแค่เวลาล่าสุดที่ใช้งาน 1 แถวต่อบัญชี (เขียนทับ ไม่เก็บประวัติ)
--   * แยกจาก profiles เพื่อไม่ให้ไปปนกับประวัติการแก้ไขบัญชี และไม่มีใครอ่านตารางตรงได้
--   * แอดมินดูได้แค่ตัวเลขรวมผ่าน admin_active_users()
-- =====================================================================
create table if not exists public.user_activity (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
create index if not exists user_activity_seen_idx on public.user_activity (last_seen_at);
alter table public.user_activity enable row level security;
-- ไม่มี policy = ไม่มีใครอ่าน/เขียนตรงได้ ต้องผ่านฟังก์ชันเท่านั้น
revoke all on public.user_activity from public, anon, authenticated;

-- บันทึกว่าผู้ใช้คนนี้กำลังใช้งาน · เขียนจริงไม่เกิน 1 ครั้งต่อนาทีต่อบัญชี
create or replace function public.touch_activity()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.user_activity (user_id, last_seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set last_seen_at = excluded.last_seen_at
  where public.user_activity.last_seen_at < now() - interval '1 minute';
end $$;
revoke execute on function public.touch_activity() from public, anon;
grant execute on function public.touch_activity() to authenticated;

-- จำนวนบัญชีที่ใช้งาน: ตอนนี้ (5 นาที) · 24 ชม. · 7 วัน · 30 วัน
create or replace function public.admin_active_users()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  return (select jsonb_build_object(
    'now', count(*) filter (where last_seen_at >= now() - interval '5 minutes'),
    'day', count(*) filter (where last_seen_at >= now() - interval '24 hours'),
    'week', count(*) filter (where last_seen_at >= now() - interval '7 days'),
    'month', count(*) filter (where last_seen_at >= now() - interval '30 days'))
    from public.user_activity);
end $$;
revoke execute on function public.admin_active_users() from public, anon;
grant execute on function public.admin_active_users() to authenticated;
