-- =====================================================================
-- หอชัวร์: ตารางหลัก + สิทธิ์การเข้าถึง (Row Level Security)
--
-- หลักความปลอดภัย:
-- * ทุกตารางเปิด RLS · ไม่มีตารางไหนเปิดให้แก้ตรงๆ จากหน้าเว็บ ยกเว้นข้อมูลของตัวเอง
-- * เบอร์โทร / LINE อยู่ใน profiles ซึ่งอ่านได้เฉพาะเจ้าของบัญชีและแอดมิน
--   อีกฝ่ายจะเห็นได้ผ่านฟังก์ชัน get_request_contact() เมื่อจ่ายครบทั้งสองฝ่ายเท่านั้น
-- * การล็อกห้อง / จ่ายเงิน / หมดเวลา ทำผ่านฟังก์ชันในฐานข้อมูล (ไฟล์ถัดไป) ไม่ให้หน้าเว็บแก้สถานะเอง
-- =====================================================================

-- ---------- ค่าตั้งค่า (แอดมินแก้ได้โดยไม่ต้องแก้โค้ด) ----------
create table public.app_settings (
  id boolean primary key default true check (id),
  seller_fee int not null default 79,            -- เจ้าของหอ: บาท / รอบ
  bill_days int not null default 30,             -- รอบบิลเจ้าของหอ (วัน)
  student_rate numeric(6,4) not null default 0.015, -- นักศึกษา 1.5% ของค่าห้อง
  resale_rate numeric(6,4) not null default 0.02,   -- คนขายต่อสัญญา 2% ของเงินประกัน
  owner_window_h numeric not null default 2,     -- เจ้าของหอต้องจ่ายภายใน 2 ชม.
  pay_window_h numeric not null default 3,       -- นักศึกษา / คนขายต่อสัญญา ภายใน 3 ชม.
  open_hour int not null default 8,              -- นับเวลาเฉพาะ 08:00–20:00
  close_hour int not null default 20,
  max_active_requests int not null default 2     -- นักศึกษาขอพร้อมกันได้สูงสุด
);
insert into public.app_settings default values;

-- ---------- บัญชีผู้ใช้ (ต่อจาก auth.users ของ Supabase) ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  nickname text,
  phone text,
  line_id text,
  -- ยืนยันตัวตนผู้ลงประกาศ
  verify_status text not null default 'none' check (verify_status in ('none', 'pending', 'approved', 'rejected')),
  verified_name text,          -- ชื่อตามบัตร (แสดงเป็น "ผู้ลงประกาศ" และใช้เทียบชื่อบัญชีรับโอน)
  verify_reason text,          -- เหตุผลที่ไม่ผ่าน
  dorm_name text,
  -- รอบบิล 79 บาท: ใช้งานได้ถึงเวลานี้ (null = ยังไม่เคยจ่าย, ผ่านไปแล้ว = หมดรอบ)
  bill_until timestamptz,
  created_at timestamptz not null default now()
);

-- คำขอยืนยันตัวตน (รูปคู่บัตรเก็บใน storage แบบส่วนตัว และลบหลังตรวจ)
create table public.verifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('rent', 'resale')),
  full_name text not null,
  phone text not null,
  line_id text not null,
  code text not null,                 -- รหัสที่ต้องเห็นในรูป
  selfie_path text,                   -- path ใน bucket id-verification (null หลังลบ)
  doc_path text,                      -- หลักฐานความเป็นเจ้าของ / สัญญาเช่า
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id)
);
create index on public.verifications (status, submitted_at);
create index on public.verifications (user_id);

-- ---------- ประกาศ: 1 โพสต์ มีได้หลายห้อง (เจ้าของหอ) / 1 ห้อง (ขายต่อสัญญา) ----------
create table public.posts (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('rent', 'resale')),
  area text not null check (area in ('city', 'mu')),
  zone text not null,
  dorm_name text not null,
  poster_name text not null,          -- ชื่อตามบัตรที่ผ่านการยืนยัน (ตั้งอัตโนมัติ)
  map_url text check (map_url is null or map_url ~ '^https?://'),
  map_image_path text,
  distance_text text,
  water_rate numeric not null check (water_rate >= 0),
  elec_rate numeric not null check (elec_rate >= 0),
  perk text,                          -- ของแถมคนจองผ่านเว็บ (เจ้าของหอ)
  contract_end date,                  -- ขายต่อสัญญา: วันสิ้นสุดสัญญา
  dorm_consent boolean not null default false, -- ขายต่อสัญญา: หอยินยอมให้โอนแล้ว
  has_document boolean not null default false, -- แนบหลักฐาน/สัญญา → ป้าย "ตรวจสอบแล้ว"
  resale_paid boolean not null default false,  -- ขายต่อสัญญา: จ่าย 2% แล้ว (ครั้งเดียวต่อประกาศ)
  status text not null default 'active' check (status in ('active', 'hidden', 'closed')),
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind = 'rent' or (contract_end is not null and dorm_consent))
);
create index on public.posts (status, area, zone);
create index on public.posts (owner_id);

create table public.rooms (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  room_no text not null,
  floor int not null check (floor between 1 and 50),
  is_air boolean not null,
  month_price int not null check (month_price > 0),
  term_price int check (term_price is null or term_price > 0),
  deposit int not null check (deposit >= 0),      -- ค่าประกัน / เงินประกันที่ผู้รับช่วงได้ต่อ
  extra_cost int not null default 0 check (extra_cost >= 0),
  ask_price int check (ask_price is null or ask_price >= 0), -- ขายต่อสัญญา: ราคาขายต่อ
  status text not null default 'available' check (status in ('available', 'rented')),
  created_at timestamptz not null default now(),
  unique (post_id, room_no)
);
create index on public.rooms (post_id);

create table public.post_photos (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  path text not null,                 -- path ใน bucket room-photos
  sort int not null default 0
);
create index on public.post_photos (post_id, sort);

-- ---------- คำขอติดต่อ ----------
-- wait = รอผู้ลงประกาศจ่าย (ห้องล็อก) | stpay = รอนักศึกษาจ่าย 1.5% (ห้องยังล็อก)
-- open = จ่ายครบ เห็นข้อมูลติดต่อ | expired | cancelled
create table public.requests (
  id bigint generated always as identity primary key,
  room_id bigint not null references public.rooms (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  nickname text not null,
  move_month text,
  budget text,
  status text not null check (status in ('wait', 'stpay', 'open', 'expired', 'cancelled')),
  owner_deadline timestamptz,
  student_deadline timestamptz,
  expire_reason text check (expire_reason in ('owner', 'student', 'closed')),
  cancel_reason text,
  discount_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- กันล็อกซ้อน: ห้องหนึ่งมีคำขอที่กำลังดำเนินการได้ครั้งละ 1 คำขอ (บังคับที่ฐานข้อมูล)
create unique index requests_one_active_per_room on public.requests (room_id) where status in ('wait', 'stpay');
create index on public.requests (student_id, status);
create index on public.requests (status, owner_deadline);
create index on public.requests (status, student_deadline);

-- ---------- การชำระเงิน (QR พร้อมเพย์ + สลิป · แอดมินตรวจ) ----------
create table public.payments (
  id bigint generated always as identity primary key,
  payer_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('owner_cycle', 'resale_fee', 'student_fee')),
  amount int not null check (amount >= 0),   -- คำนวณที่ฐานข้อมูล ไม่รับจากหน้าเว็บ
  post_id bigint references public.posts (id) on delete set null,
  request_id bigint references public.requests (id) on delete set null,
  ref text not null,
  slip_path text not null,                   -- path ใน bucket slips
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reject_reason text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id)
);
create index on public.payments (status, created_at);
create index on public.payments (payer_id);
-- กันสลิปเดียวกันใช้ซ้ำ
create unique index payments_unique_slip on public.payments (slip_path);

-- ---------- รีวิว (เฉพาะคนที่ติดต่อผ่านเว็บสำเร็จ) ----------
create table public.reviews (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  request_id bigint not null unique references public.requests (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  author_label text not null default 'ผู้ใช้ที่ติดต่อแล้ว',
  stars int not null check (stars between 1 and 5),
  body text not null check (length(body) between 1 and 1000),
  hidden boolean not null default false,     -- แอดมินซ่อนรีวิวที่ไม่เหมาะสม
  created_at timestamptz not null default now()
);
create index on public.reviews (post_id);

-- ---------- บันทึกการกระทำของแอดมิน ----------
create table public.admin_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id),
  action text not null,
  target text,
  detail jsonb,
  at timestamptz not null default now()
);

-- =====================================================================
-- ตัวช่วยสิทธิ์
-- =====================================================================
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;

create or replace function public.is_verified()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and verify_status = 'approved');
$$;

-- สร้าง profile อัตโนมัติเมื่อมีผู้ใช้ใหม่สมัคร
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ผู้ใช้แก้ profile ตัวเองได้เฉพาะชื่อเล่น/เบอร์/LINE/ชื่อหอ ห้ามแก้ role, สถานะยืนยัน, รอบบิล
create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() and current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role
       or new.verify_status is distinct from old.verify_status
       or new.verified_name is distinct from old.verified_name
       or new.verify_reason is distinct from old.verify_reason
       or new.bill_until is distinct from old.bill_until then
      raise exception 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ตั้งชื่อผู้ลงประกาศจากชื่อที่ยืนยันแล้ว และกันผู้ใช้แก้สถานะ/ค่าที่ระบบเป็นคนตั้ง
create or replace function public.guard_post_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.poster_name := (select verified_name from public.profiles where id = new.owner_id);
      new.resale_paid := false;
      new.status := 'active';
      new.hidden_at := null;
    else
      if new.owner_id is distinct from old.owner_id or new.kind is distinct from old.kind
         or new.resale_paid is distinct from old.resale_paid or new.poster_name is distinct from old.poster_name
         or new.hidden_at is distinct from old.hidden_at
         or (new.status is distinct from old.status and not (old.status <> 'closed' and new.status = 'closed')) then
        raise exception 'แก้ไขสถานะประกาศได้ผ่านปุ่มในหน้าจัดการประกาศเท่านั้น';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger posts_guard before insert or update on public.posts
  for each row execute function public.guard_post_write();

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.verifications enable row level security;
alter table public.posts enable row level security;
alter table public.rooms enable row level security;
alter table public.post_photos enable row level security;
alter table public.requests enable row level security;
alter table public.payments enable row level security;
alter table public.reviews enable row level security;
alter table public.admin_log enable row level security;

-- ค่าตั้งค่า: ทุกคนอ่านได้ (หน้าเว็บใช้แสดงราคา) · แก้ได้เฉพาะแอดมิน
create policy "settings: read all" on public.app_settings for select using (true);
create policy "settings: admin update" on public.app_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- profiles: อ่าน/แก้ได้เฉพาะของตัวเอง (เบอร์และ LINE ไม่หลุดไปหาคนอื่น) · แอดมินอ่านได้ทุกคน
create policy "profiles: own or admin read" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "profiles: own update" on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()))
  with check (id = (select auth.uid()) or (select public.is_admin()));

-- verifications: ส่งผ่านฟังก์ชัน submit_verification() · อ่านได้เฉพาะของตัวเองและแอดมิน
create policy "verifications: own or admin read" on public.verifications for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- posts: ทุกคนเห็นประกาศที่เปิดอยู่ · เจ้าของเห็นทุกประกาศของตัวเอง
create policy "posts: public active" on public.posts for select
  using (status = 'active' or owner_id = (select auth.uid()) or (select public.is_admin()));
create policy "posts: verified insert own" on public.posts for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select public.is_verified()));
create policy "posts: owner update" on public.posts for update to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()))
  with check (owner_id = (select auth.uid()) or (select public.is_admin()));

-- rooms / photos: ตามสิทธิ์ของโพสต์
create policy "rooms: visible with post" on public.rooms for select
  using (exists (select 1 from public.posts p where p.id = post_id
    and (p.status = 'active' or p.owner_id = (select auth.uid()) or (select public.is_admin()))));
create policy "rooms: owner insert" on public.rooms for insert to authenticated
  with check (exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())));
create policy "rooms: owner update" on public.rooms for update to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())));

create policy "photos: visible with post" on public.post_photos for select
  using (exists (select 1 from public.posts p where p.id = post_id
    and (p.status = 'active' or p.owner_id = (select auth.uid()) or (select public.is_admin()))));
create policy "photos: owner insert" on public.post_photos for insert to authenticated
  with check (exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())));
create policy "photos: owner delete" on public.post_photos for delete to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())));

-- requests: นักศึกษาเห็นคำขอของตัวเอง · เจ้าของประกาศเห็นคำขอที่เข้ามาที่ห้องตัวเอง
-- (สร้าง/ยกเลิก/เปลี่ยนสถานะ ผ่านฟังก์ชันเท่านั้น)
create policy "requests: student or post owner read" on public.requests for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_admin())
    or exists (select 1 from public.rooms r join public.posts p on p.id = r.post_id
               where r.id = room_id and p.owner_id = (select auth.uid())));

-- payments: เห็นของตัวเอง · ส่งผ่าน submit_payment()
create policy "payments: own or admin read" on public.payments for select to authenticated
  using (payer_id = (select auth.uid()) or (select public.is_admin()));

-- reviews: ทุกคนอ่านรีวิวที่ไม่ถูกซ่อน · เขียนผ่าน add_review()
create policy "reviews: public read" on public.reviews for select
  using (not hidden or (select public.is_admin()));
create policy "reviews: admin update" on public.reviews for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- admin_log: แอดมินอ่านได้เท่านั้น
create policy "admin_log: admin read" on public.admin_log for select to authenticated
  using ((select public.is_admin()));
