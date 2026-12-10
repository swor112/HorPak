-- แจ้งเตือนกลุ่ม "ผู้ลงประกาศ / เจ้าของหอ" (audience = 'seller') วัดจากบัญชีที่ยืนยันตัวตนผ่านแล้ว
-- แทนประเภทบัญชีที่เลือกตอนสมัคร · บัญชีทั่วไปที่ยังไม่ยืนยันจะเห็นเฉพาะที่ส่งถึง "ทุกบัญชี" (และ "ผู้หาห้อง")
create or replace function public.notif_visible(n public.notifications)
returns boolean language sql stable security definer set search_path = '' as $$
  select n.user_id = auth.uid()
    or (n.user_id is null and (n.audience = 'all'
        or (n.audience = 'seeker' and coalesce((select account_type from public.profiles where id = auth.uid()), 'seeker') = 'seeker')
        or (n.audience = 'seller' and exists (select 1 from public.profiles where id = auth.uid() and verify_status = 'approved'))));
$$;
