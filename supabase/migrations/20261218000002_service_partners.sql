-- =====================================================================
-- บริการเสริม (บริการรองจากหอพัก/บ้านเช่า): รับย้ายของ · ทำความสะอาดห้อง · ซักผ้า
--   * แอดมินเป็นคนเพิ่มพาร์ทเนอร์เอง (ไม่เปิดให้ลงเอง)
--   * เว็บไม่เก็บค่าบริการ/เปอร์เซ็นต์ใดๆ ลูกค้าติดต่อพาร์ทเนอร์โดยตรง จึงแสดงเบอร์และ LINE ได้เลย
--   * แต่ละพาร์ทเนอร์มีโซนที่ให้บริการ (ชุดโซนเดียวกับหอพักใน lib/config.ts AREAS) เพราะรับงานได้ในระยะจำกัด
--   * PDPA: เบอร์/LINE ของพาร์ทเนอร์เป็นข้อมูลส่วนบุคคล → เปิดแสดง (active) ได้เมื่อแอดมินบันทึกว่าได้รับความยินยอมแล้วเท่านั้น
--     (consent_at/consent_by บันทึกครั้งแรกครั้งเดียว ไม่ทับ · บังคับทั้งใน RPC และ CHECK ของตาราง)
-- =====================================================================
create table public.service_partners (
  id bigint generated always as identity primary key,
  service text not null check (service in ('move', 'clean', 'laundry')),
  name text not null check (length(btrim(name)) between 1 and 80),
  detail text check (detail is null or length(detail) <= 500),
  price_text text check (price_text is null or length(price_text) <= 80),
  zones text[] not null check (cardinality(zones) between 1 and 20),
  -- ต้องมีตัวเลขจริง 6–15 ตัว (กัน '------' หรือ '+ + +' ที่ผ่าน regex ตัวอักษรอย่างเดียว)
  phone text check (phone is null or (phone ~ '^[0-9+\- ]{6,20}$' and regexp_replace(phone, '[^0-9]', '', 'g') ~ '^[0-9]{6,15}$')),
  line_id text check (line_id is null or line_id ~ '^@?[A-Za-z0-9._\-]{1,40}$'),
  sort int not null default 100,
  active boolean not null default true,
  consent_at timestamptz,             -- วันที่แอดมินยืนยันว่าพาร์ทเนอร์ยินยอมให้แสดงเบอร์/LINE
  consent_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (phone is not null or line_id is not null),
  constraint service_partners_active_consent check (not active or consent_at is not null)
);
create index service_partners_list_idx on public.service_partners (service, active, sort);
create index service_partners_zones_idx on public.service_partners using gin (zones);
alter table public.service_partners enable row level security;
-- ทุกคนเห็นเฉพาะพาร์ทเนอร์ที่เปิดแสดง · แอดมินเห็นทั้งหมด
drop policy if exists "service_partners: read active" on public.service_partners;
create policy "service_partners: read active" on public.service_partners for select using (active or (select public.is_admin()));
-- Supabase ให้ ALL กับ anon/authenticated อยู่แล้ว → ถอนทั้งหมดก่อน ให้เหลือแค่อ่าน (เขียนได้ผ่าน RPC แอดมินเท่านั้น)
revoke all on public.service_partners from anon, authenticated, public;
-- อ่านได้รายคอลัมน์: ไม่ให้ consent_by (UUID แอดมิน) / created_at หลุดออก API สาธารณะ → select * จะได้ 42501
-- (RPC แอดมินเป็น security definer จึงไม่ติดสิทธิ์รายคอลัมน์)
grant select (id, service, name, detail, price_text, zones, phone, line_id, sort, active, consent_at)
  on public.service_partners to anon, authenticated;

-- ---------- แอดมินเพิ่ม/แก้ (p_id null = เพิ่มใหม่) ----------
-- ลบ signature เก่า (ไม่มี p_consent) กันมี 2 overload ถ้าเคยรันไฟล์รุ่นก่อน → เรียกแบบระบุชื่อพารามิเตอร์แล้วกำกวม
drop function if exists public.admin_save_service_partner(bigint, text, text, text, text, text[], text, text, int, boolean);
create or replace function public.admin_save_service_partner(
  p_id bigint, p_service text, p_name text, p_detail text, p_price text, p_zones text[],
  p_phone text, p_line text, p_sort int default 100, p_active boolean default true, p_consent boolean default false)
returns public.service_partners language plpgsql security definer set search_path = '' as $$
declare r public.service_partners; old public.service_partners; z text[]; c_at timestamptz; c_by uuid;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  -- โซนตัดช่องว่าง/ค่าซ้ำ · ต้องเลือกอย่างน้อย 1 โซน
  z := (select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(p_zones, '{}')) x where coalesce(btrim(x), '') <> '');
  if z is null then raise exception 'เลือกโซนที่ให้บริการอย่างน้อย 1 โซน'; end if;
  if cardinality(z) > 20 or exists (select 1 from unnest(z) x where length(x) > 40) then raise exception 'โซนไม่ถูกต้อง'; end if;
  -- coalesce กัน null หลุดผ่าน (null not in (...) = null ไม่ raise) แล้วไปชน check ด้วยข้อความอังกฤษ
  if coalesce(p_service, '') not in ('move', 'clean', 'laundry') then raise exception 'เลือกประเภทบริการ'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'ใส่ชื่อพาร์ทเนอร์'; end if;
  if length(btrim(p_name)) > 80 then raise exception 'ชื่อพาร์ทเนอร์ยาวเกิน 80 ตัวอักษร'; end if;
  if length(btrim(p_detail)) > 500 then raise exception 'รายละเอียดยาวเกิน 500 ตัวอักษร'; end if;
  if length(btrim(p_price)) > 80 then raise exception 'ข้อความราคายาวเกิน 80 ตัวอักษร'; end if;
  if nullif(btrim(p_phone), '') is null and nullif(btrim(p_line), '') is null then raise exception 'ใส่เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง'; end if;
  if nullif(btrim(p_phone), '') !~ '^[0-9+\- ]{6,20}$'
     or regexp_replace(nullif(btrim(p_phone), ''), '[^0-9]', '', 'g') !~ '^[0-9]{6,15}$' then raise exception 'เบอร์โทรไม่ถูกต้อง'; end if;
  if nullif(btrim(p_line), '') !~ '^@?[A-Za-z0-9._\-]{1,40}$' then raise exception 'LINE ID ไม่ถูกต้อง'; end if;
  -- ความยินยอม: แถวเดิมมีแล้วคงค่าเดิม (ล็อกแถวกันแอดมิน 2 คนบันทึกทับกัน) · ยังไม่มีและติ๊กยินยอม → บันทึกตอนนี้
  if p_id is not null then
    select * into old from public.service_partners where id = p_id for update;
    if not found then raise exception 'ไม่พบพาร์ทเนอร์นี้'; end if;
    c_at := old.consent_at; c_by := old.consent_by;
  end if;
  if c_at is null and coalesce(p_consent, false) then c_at := now(); c_by := auth.uid(); end if;
  if coalesce(p_active, true) and c_at is null then
    raise exception 'ต้องได้รับความยินยอมจากพาร์ทเนอร์ก่อนแสดงเบอร์/LINE บนเว็บ';
  end if;
  if p_id is null then
    insert into public.service_partners (service, name, detail, price_text, zones, phone, line_id, sort, active, consent_at, consent_by)
    values (p_service, btrim(p_name), nullif(btrim(p_detail), ''), nullif(btrim(p_price), ''), z,
            nullif(btrim(p_phone), ''), nullif(btrim(p_line), ''), coalesce(p_sort, 100), coalesce(p_active, true), c_at, c_by)
    returning * into r;
  else
    update public.service_partners set service = p_service, name = btrim(p_name), detail = nullif(btrim(p_detail), ''),
      price_text = nullif(btrim(p_price), ''), zones = z, phone = nullif(btrim(p_phone), ''),
      line_id = nullif(btrim(p_line), ''), sort = coalesce(p_sort, 100), active = coalesce(p_active, true),
      consent_at = c_at, consent_by = c_by
    where id = p_id returning * into r;
  end if;
  -- ไม่บันทึกเบอร์/LINE ลง log (PII) เก็บแค่ว่ามีความยินยอมหรือยัง
  perform public.log_admin('service_partner_save', r.id::text, jsonb_build_object('service', r.service, 'name', r.name, 'zones', r.zones,
    'active', r.active, 'consent', r.consent_at is not null));
  return r;
end $$;
revoke execute on function public.admin_save_service_partner(bigint, text, text, text, text, text[], text, text, int, boolean, boolean) from public, anon;
grant execute on function public.admin_save_service_partner(bigint, text, text, text, text, text[], text, text, int, boolean, boolean) to authenticated;

create or replace function public.admin_delete_service_partner(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  delete from public.service_partners where id = p_id;
  perform public.log_admin('service_partner_delete', p_id::text, '{}'::jsonb);
end $$;
revoke execute on function public.admin_delete_service_partner(bigint) from public, anon;
grant execute on function public.admin_delete_service_partner(bigint) to authenticated;
