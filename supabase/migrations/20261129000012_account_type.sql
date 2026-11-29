-- แยกประเภทบัญชีตอนสมัคร: หาห้อง (seeker) / เจ้าของหอ (owner) / ขายต่อสัญญา (resale)
-- * บัญชีเดิมเป็น null (ใช้งานได้ทุกเมนูเหมือนเดิม)
-- * ลูกค้า (seeker) กรอกแค่ชื่อ เบอร์ LINE ไม่ต้องส่งรูปบัตร
-- * คนขาย (owner/resale) ยังต้องยืนยันตัวตนที่ /verify ก่อนลงประกาศเหมือนเดิม
-- * เปลี่ยนประเภทเองได้ (เช่น ลูกค้าอยากขายสัญญาทีหลัง) เพราะไม่ใช่สิทธิ์พิเศษ สิทธิ์ลงประกาศยังผูกกับ verify_status

alter table public.profiles
  add column if not exists account_type text check (account_type in ('seeker', 'owner', 'resale'));

-- สร้าง profile จากข้อมูลที่กรอกตอนสมัคร (ส่งมาใน user metadata) · ตัดช่องว่างและจำกัดความยาวกันข้อมูลขยะ
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  t text := m->>'account_type';
begin
  insert into public.profiles (id, account_type, nickname, phone, line_id, dorm_name)
  values (
    new.id,
    case when t in ('seeker', 'owner', 'resale') then t end,
    nullif(left(trim(m->>'nickname'), 120), ''),
    nullif(left(regexp_replace(coalesce(m->>'phone', ''), '[^0-9+]', '', 'g'), 20), ''),
    nullif(left(trim(m->>'line_id'), 50), ''),
    case when t = 'owner' then nullif(left(trim(m->>'dorm_name'), 120), '') end
  )
  on conflict do nothing;
  return new;
end $$;
