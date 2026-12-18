-- =====================================================================
-- บริการเสริม (บริการรองจากหอพัก/บ้านเช่า): รับย้ายของ · ทำความสะอาดห้อง · ซักผ้า
--   * แอดมินเป็นคนเพิ่มพาร์ทเนอร์เอง (ไม่เปิดให้ลงเอง)
--   * เว็บไม่เก็บค่าบริการ/เปอร์เซ็นต์ใดๆ ลูกค้าติดต่อพาร์ทเนอร์โดยตรง จึงแสดงเบอร์และ LINE ได้เลย
--   * แต่ละพาร์ทเนอร์มีโซนที่ให้บริการ (ชุดโซนเดียวกับหอพักใน lib/config.ts AREAS) เพราะรับงานได้ในระยะจำกัด
-- =====================================================================
create table public.service_partners (
  id bigint generated always as identity primary key,
  service text not null check (service in ('move', 'clean', 'laundry')),
  name text not null check (length(btrim(name)) between 1 and 80),
  detail text check (detail is null or length(detail) <= 500),
  price_text text check (price_text is null or length(price_text) <= 80),
  zones text[] not null check (cardinality(zones) between 1 and 20),
  phone text check (phone is null or phone ~ '^[0-9+\- ]{6,20}$'),
  line_id text check (line_id is null or line_id ~ '^@?[A-Za-z0-9._\-]{1,40}$'),
  sort int not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (phone is not null or line_id is not null)
);
create index on public.service_partners (service, active, sort);
create index on public.service_partners using gin (zones);
alter table public.service_partners enable row level security;
-- ทุกคนเห็นเฉพาะพาร์ทเนอร์ที่เปิดแสดง · แอดมินเห็นทั้งหมด
create policy "service_partners: read active" on public.service_partners for select using (active or public.is_admin());
revoke all on public.service_partners from anon, public;
grant select on public.service_partners to anon, authenticated;

-- ---------- แอดมินเพิ่ม/แก้ (p_id null = เพิ่มใหม่) ----------
create or replace function public.admin_save_service_partner(
  p_id bigint, p_service text, p_name text, p_detail text, p_price text, p_zones text[],
  p_phone text, p_line text, p_sort int default 100, p_active boolean default true)
returns public.service_partners language plpgsql security definer set search_path = '' as $$
declare r public.service_partners; z text[];
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  -- โซนตัดช่องว่าง/ค่าซ้ำ · ต้องเลือกอย่างน้อย 1 โซน
  z := (select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(p_zones, '{}')) x where coalesce(btrim(x), '') <> '');
  if z is null then raise exception 'เลือกโซนที่ให้บริการอย่างน้อย 1 โซน'; end if;
  if cardinality(z) > 20 or exists (select 1 from unnest(z) x where length(x) > 40) then raise exception 'โซนไม่ถูกต้อง'; end if;
  if p_service not in ('move', 'clean', 'laundry') then raise exception 'เลือกประเภทบริการ'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'ใส่ชื่อพาร์ทเนอร์'; end if;
  if nullif(btrim(p_phone), '') is null and nullif(btrim(p_line), '') is null then raise exception 'ใส่เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง'; end if;
  if p_id is null then
    insert into public.service_partners (service, name, detail, price_text, zones, phone, line_id, sort, active)
    values (p_service, btrim(p_name), nullif(btrim(p_detail), ''), nullif(btrim(p_price), ''), z,
            nullif(btrim(p_phone), ''), nullif(btrim(p_line), ''), coalesce(p_sort, 100), coalesce(p_active, true))
    returning * into r;
  else
    update public.service_partners set service = p_service, name = btrim(p_name), detail = nullif(btrim(p_detail), ''),
      price_text = nullif(btrim(p_price), ''), zones = z, phone = nullif(btrim(p_phone), ''),
      line_id = nullif(btrim(p_line), ''), sort = coalesce(p_sort, 100), active = coalesce(p_active, true)
    where id = p_id returning * into r;
    if r.id is null then raise exception 'ไม่พบพาร์ทเนอร์นี้'; end if;
  end if;
  perform public.log_admin('service_partner_save', r.id::text, jsonb_build_object('service', r.service, 'name', r.name, 'zones', r.zones, 'active', r.active));
  return r;
end $$;
revoke execute on function public.admin_save_service_partner(bigint, text, text, text, text, text[], text, text, int, boolean) from public, anon;
grant execute on function public.admin_save_service_partner(bigint, text, text, text, text, text[], text, text, int, boolean) to authenticated;

create or replace function public.admin_delete_service_partner(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  delete from public.service_partners where id = p_id;
  perform public.log_admin('service_partner_delete', p_id::text, '{}'::jsonb);
end $$;
revoke execute on function public.admin_delete_service_partner(bigint) from public, anon;
grant execute on function public.admin_delete_service_partner(bigint) to authenticated;
