-- =====================================================================
-- แก้บั๊ก: กระดิ่งของแอดมินเคยเห็นแจ้งเตือนส่วนตัวของผู้ใช้ทุกคน (policy มี is_admin)
-- ขณะที่ตัวเลขบนกระดิ่ง (notif_unread) นับเฉพาะของตัวเอง → ไม่ตรงกัน และเห็นข้อมูลเกินจำเป็น
-- แก้: policy อ่านแถว = เฉพาะของตัวเอง + ประกาศกลุ่มที่ตรงประเภท (เหมือนทุกคน)
--      แอดมินจัดการประกาศกลุ่มผ่านฟังก์ชันเฉพาะ (admin_list_notifications) แทน
-- =====================================================================
drop policy if exists "notifications: own or audience" on public.notifications;
create policy "notifications: own or audience" on public.notifications for select to authenticated
  using (public.notif_visible(notifications));

-- แอดมินดูประกาศกลุ่มทั้งหมดที่เคยส่ง (ไว้แก้/ลบ) ไม่รวมแจ้งเตือนส่วนตัวของผู้ใช้
create or replace function public.admin_list_notifications(p_limit int default 50)
returns setof public.notifications language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  return query select * from public.notifications where user_id is null
    order by created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;
revoke execute on function public.admin_list_notifications(int) from public, anon;
grant execute on function public.admin_list_notifications(int) to authenticated;
