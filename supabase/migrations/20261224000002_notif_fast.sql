-- กระดิ่งแจ้งเตือน: เดิมเรียก notif_visible() ทีละแถวทั้งตาราง (ใช้ดัชนีไม่ได้) และเรียกทุกหน้าที่คนล็อกอินเปิด
-- ทดสอบโหลด: กินเวลาฐานข้อมูล 87% และช้าลงเรื่อยๆ ตามจำนวนแจ้งเตือนทั้งเว็บ
-- แก้: หากลุ่มของผู้ใช้ครั้งเดียว แล้วค้นด้วยดัชนีที่มีอยู่ · ใครเห็นอะไรเหมือนเดิมทุกอย่าง

-- กลุ่มประกาศที่บัญชีนี้ต้องเห็น: ทุกคน / ผู้หาห้อง / ผู้ลงประกาศที่ยืนยันตัวตนแล้ว
create or replace function public.notif_audiences()
returns text[] language sql stable security definer set search_path = '' as $$
  select array['all']
    || case when coalesce((select account_type from public.profiles where id = auth.uid()), 'seeker') = 'seeker' then array['seeker'] else '{}'::text[] end
    || case when exists (select 1 from public.profiles where id = auth.uid() and verify_status = 'approved') then array['seller'] else '{}'::text[] end;
$$;
revoke execute on function public.notif_audiences() from public, anon;
grant execute on function public.notif_audiences() to authenticated;

drop policy if exists "notifications: own or audience" on public.notifications;
create policy "notifications: own or audience" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) or (user_id is null and audience = any ((select public.notif_audiences())::text[])));

create or replace function public.notif_unread()
returns int language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() as id, (select notif_seen_at from public.profiles where id = auth.uid()) as seen, public.notif_audiences() as aud)
  select ((select count(*) from public.notifications n where n.user_id = (select id from me) and n.created_at > (select seen from me))
        + (select count(*) from public.notifications n where n.user_id is null
             and n.audience = any ((select aud from me)::text[]) and n.created_at > (select seen from me)))::int;
$$;

drop function if exists public.notif_visible(public.notifications);
