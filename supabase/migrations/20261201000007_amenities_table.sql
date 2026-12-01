-- =====================================================================
-- สิ่งอำนวยความสะดวก: ย้ายจากรายการตายตัวในโค้ด มาเป็นตารางที่แอดมินเพิ่ม/ลบ/แก้ได้เอง
--   * เจ้าของหอติ๊กตอนลงประกาศ (เฉพาะรายการที่เปิดใช้) · ลูกค้าเห็นในหน้ารายละเอียด
--   * ปิดใช้ (active=false) = ไม่ให้ติ๊กใหม่ แต่ประกาศเก่าที่มีอยู่ยังแสดงป้ายได้
-- =====================================================================
create table public.amenities (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  label text not null check (length(btrim(label)) between 1 and 40),
  sort int not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.amenities enable row level security;
create policy "amenities: read all" on public.amenities for select using (true);
-- แก้ผ่านฟังก์ชันแอดมินเท่านั้น (ไม่มี policy insert/update/delete)
revoke all on public.amenities from anon, public;
grant select on public.amenities to anon, authenticated;

-- ย้ายรายการเดิม 11 อย่างเข้าตาราง
insert into public.amenities (key, label, sort) values
  ('wifi','Wi-Fi',10),('car_park','ที่จอดรถยนต์',20),('moto_park','ที่จอดมอเตอร์ไซค์',30),
  ('laundry','เครื่องซักผ้าหยอดเหรียญ',40),('cctv','กล้องวงจรปิด',50),('keycard','คีย์การ์ด',60),
  ('water_heater','เครื่องทำน้ำอุ่น',70),('furniture','เฟอร์นิเจอร์ครบ',80),('fridge','ตู้เย็น',90),
  ('pets','เลี้ยงสัตว์ได้',100),('no_curfew','ไม่มีเวลาปิดหอ',110)
on conflict (key) do nothing;

-- เลิก check แบบตายตัว → ใช้ trigger ตรวจว่าทุก key มีอยู่จริงในตาราง (กันค่าขยะ)
alter table public.posts drop constraint if exists posts_amenities_ok;
create or replace function public.guard_post_amenities()
returns trigger language plpgsql set search_path = '' as $$
declare bad text;
begin
  if new.amenities is distinct from coalesce(old.amenities, '{}') then
    if cardinality(new.amenities) > 40 then raise exception 'เลือกสิ่งอำนวยความสะดวกได้สูงสุด 40 อย่าง'; end if;
    if array_length(new.amenities, 1) is not null and exists (
         select 1 from unnest(new.amenities) a where a is null or a = '') then
      raise exception 'รายการสิ่งอำนวยความสะดวกไม่ถูกต้อง'; end if;
    select a into bad from unnest(new.amenities) a
      where not exists (select 1 from public.amenities am where am.key = a) limit 1;
    if bad is not null then raise exception 'ไม่พบสิ่งอำนวยความสะดวก "%" ในระบบ', bad; end if;
    -- กันค่าซ้ำ
    new.amenities := (select array_agg(distinct a order by a) from unnest(new.amenities) a);
  end if;
  return new;
end $$;
revoke execute on function public.guard_post_amenities() from public, anon, authenticated;
create trigger posts_amenities_guard before insert or update of amenities on public.posts
  for each row execute function public.guard_post_amenities();

-- ---------- ฟังก์ชันแอดมินจัดการรายการ ----------
create or replace function public.admin_save_amenity(p_key text, p_label text, p_sort int default 100, p_active boolean default true)
returns public.amenities language plpgsql security definer set search_path = '' as $$
declare r public.amenities;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if coalesce(trim(p_label), '') = '' then raise exception 'ใส่ชื่อรายการ'; end if;
  if p_key is null or p_key !~ '^[a-z][a-z0-9_]{1,30}$' then raise exception 'รหัสต้องเป็น a-z, 0-9, _ (ขึ้นต้นด้วยตัวอักษร) เช่น wifi, car_park'; end if;
  insert into public.amenities (key, label, sort, active)
  values (lower(p_key), left(trim(p_label), 40), coalesce(p_sort, 100), coalesce(p_active, true))
  on conflict (key) do update set label = left(trim(p_label), 40), sort = coalesce(p_sort, 100), active = coalesce(p_active, true)
  returning * into r;
  perform public.log_admin('amenity_save', r.key, jsonb_build_object('label', r.label, 'active', r.active, 'sort', r.sort));
  return r;
end $$;
revoke execute on function public.admin_save_amenity(text, text, int, boolean) from public, anon;
grant execute on function public.admin_save_amenity(text, text, int, boolean) to authenticated;

-- ลบได้เฉพาะรายการที่ยังไม่มีประกาศไหนใช้ (ไม่งั้นให้ปิดใช้แทน เพื่อไม่ให้ป้ายในประกาศเก่าหาย)
create or replace function public.admin_delete_amenity(p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare used int;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select count(*) into used from public.posts where p_key = any(amenities);
  if used > 0 then raise exception 'มี % ประกาศใช้รายการนี้อยู่ ปิดใช้แทนการลบ (ประกาศเก่าจะได้ยังแสดงป้ายนี้)', used; end if;
  delete from public.amenities where key = lower(p_key);
  perform public.log_admin('amenity_delete', p_key, '{}'::jsonb);
end $$;
revoke execute on function public.admin_delete_amenity(text) from public, anon;
grant execute on function public.admin_delete_amenity(text) to authenticated;
