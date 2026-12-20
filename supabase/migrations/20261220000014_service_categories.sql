-- =====================================================================
-- หมวดบริการเสริมแบบแอดมินจัดการเอง (เดิมล็อกไว้ 3 หมวด: move / clean / laundry)
--   * แอดมินเพิ่ม/แก้หมวดได้: ชื่อไทย/อังกฤษ คำอธิบายสั้น ไอคอน รูปภาพ ราคาเริ่มต้น ลำดับ เปิด/ปิด
--   * รูปหมวดอยู่ใน bucket site-assets (สาธารณะ ไม่เกิน 200 KB) ที่ services/<key>-<เวลา>.jpg
--   * ลบหมวดได้เฉพาะที่ไม่มีพาร์ทเนอร์ใช้อยู่ (ไม่อยากแสดงก็กดปิดหมวดแทน)
--   * แอดมินแก้ข้อความราคาของพาร์ทเนอร์แต่ละรายได้ (admin_set_partner_price)
-- =====================================================================

create table if not exists public.service_categories (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,29}$'),
  th text not null check (length(btrim(th)) between 1 and 40),
  en text not null check (length(btrim(en)) between 1 and 40),
  sub_th text check (sub_th is null or length(sub_th) <= 120),
  sub_en text check (sub_en is null or length(sub_en) <= 120),
  icon text not null default 'sparkles' check (icon ~ '^[a-z0-9-]{1,30}$'),
  photo_path text check (photo_path is null or photo_path ~ '^services/[a-z][a-z0-9_]{1,29}-[0-9]{10,16}\.(jpg|png|webp)$'),
  price_from int check (price_from is null or price_from between 0 and 1000000),
  sort int not null default 100 check (sort between 0 and 10000),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.service_categories (key, th, en, sub_th, sub_en, icon, sort) values
  ('move', 'รับย้ายหอ', 'Moving', 'ขนของย้ายหอ ย้ายบ้าน', 'Move your stuff between dorms or houses', 'truck', 10),
  ('clean', 'ทำความสะอาดห้อง', 'Room cleaning', 'ทำความสะอาดก่อนเข้าอยู่ หรือก่อนย้ายออก', 'Clean before moving in or out', 'sparkles', 20),
  ('laundry', 'รับซักผ้า', 'Laundry', 'ซัก อบ พับ รับส่งถึงที่พัก', 'Wash, dry, fold, pickup & delivery', 'shirt', 30)
on conflict (key) do nothing;

alter table public.service_categories enable row level security;
drop policy if exists "service_categories: public active" on public.service_categories;
create policy "service_categories: public active" on public.service_categories for select
  using (active or (select public.is_admin()));
revoke all on public.service_categories from anon, authenticated, public;
grant select on public.service_categories to anon, authenticated;

-- พาร์ทเนอร์ต้องอยู่ในหมวดที่มีจริง (แทน check ตายตัว 3 หมวด)
alter table public.service_partners drop constraint if exists service_partners_service_check;
alter table public.service_partners drop constraint if exists service_partners_service_fkey;
alter table public.service_partners add constraint service_partners_service_fkey
  foreign key (service) references public.service_categories (key) on update cascade on delete restrict;

-- ฟังก์ชันเดิมที่เช็คหมวดแบบตายตัว: เปลี่ยนเป็นอ่านจากตาราง (แก้เฉพาะบรรทัดนั้น ส่วนอื่นคงเดิม)
do $$
declare f record; def text; n text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where s.nspname = 'public' and p.proname in ('apply_service_partner', 'admin_save_service_partner', 'admin_set_partner_signup', 'admin_review_service_partner') loop
    def := pg_get_functiondef(f.oid);
    n := def;
    if f.proname = 'apply_service_partner' then
      n := replace(n, $q$if coalesce(p_service, '') not in ('move', 'clean', 'laundry') then$q$,
        $q$if not exists (select 1 from public.service_categories c where c.key = coalesce(p_service, '') and c.active) then$q$);
    elsif f.proname = 'admin_save_service_partner' then
      n := replace(n, $q$if coalesce(p_service, '') not in ('move', 'clean', 'laundry') then$q$,
        $q$if not exists (select 1 from public.service_categories c where c.key = coalesce(p_service, '')) then$q$);
    elsif f.proname = 'admin_set_partner_signup' then
      n := replace(n, $q$x not in ('move', 'clean', 'laundry')$q$,
        $q$not exists (select 1 from public.service_categories c where c.key = x)$q$);
    else
      n := replace(n, $q$case sp.service when 'move' then 'รับย้ายหอ' when 'clean' then 'ทำความสะอาดห้อง' else 'รับซักผ้า' end$q$,
        $q$coalesce((select c.th from public.service_categories c where c.key = sp.service), sp.service)$q$);
    end if;
    if n = def then raise exception 'service_categories: แก้ฟังก์ชัน % ไม่สำเร็จ (โค้ดเดิมไม่ตรง)', f.proname; end if;
    execute n;
  end loop;
end $$;

-- แอดมินเพิ่ม/แก้หมวด
create or replace function public.admin_save_service_category(
  p_key text, p_th text, p_en text, p_sub_th text, p_sub_en text, p_icon text,
  p_photo_path text, p_price_from int, p_sort int, p_active boolean)
returns public.service_categories language plpgsql security definer set search_path = '' as $$
declare r public.service_categories; k text := lower(btrim(coalesce(p_key, '')));
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_save_service_category')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if k !~ '^[a-z][a-z0-9_]{1,29}$' then raise exception 'รหัสหมวดใช้ a-z ตัวเลข และ _ ขึ้นต้นด้วยตัวอักษร ยาว 2–30 ตัว'; end if;
  if coalesce(btrim(p_th), '') = '' or length(btrim(p_th)) > 40 then raise exception 'ใส่ชื่อหมวด (ไทย) ไม่เกิน 40 ตัวอักษร'; end if;
  if length(btrim(coalesce(p_en, ''))) > 40 then raise exception 'ชื่อหมวด (อังกฤษ) ยาวเกิน 40 ตัวอักษร'; end if;
  if length(btrim(coalesce(p_sub_th, ''))) > 120 or length(btrim(coalesce(p_sub_en, ''))) > 120 then raise exception 'คำอธิบายยาวเกิน 120 ตัวอักษร'; end if;
  if p_price_from is not null and (p_price_from < 0 or p_price_from > 1000000) then raise exception 'ราคาเริ่มต้นต้องอยู่ระหว่าง 0–1,000,000 บาท'; end if;
  if nullif(p_photo_path, '') is not null and p_photo_path !~ ('^services/' || k || '-[0-9]{10,16}\.(jpg|png|webp)$') then raise exception 'ที่อยู่รูปไม่ถูกต้อง'; end if;
  insert into public.service_categories as c (key, th, en, sub_th, sub_en, icon, photo_path, price_from, sort, active, updated_at)
  values (k, btrim(p_th), coalesce(nullif(btrim(p_en), ''), btrim(p_th)), nullif(btrim(p_sub_th), ''), nullif(btrim(p_sub_en), ''),
          coalesce(nullif(btrim(p_icon), ''), 'sparkles'), nullif(p_photo_path, ''), p_price_from, coalesce(p_sort, 100), coalesce(p_active, true), now())
  on conflict (key) do update set th = excluded.th, en = excluded.en, sub_th = excluded.sub_th, sub_en = excluded.sub_en,
    icon = excluded.icon, photo_path = excluded.photo_path, price_from = excluded.price_from, sort = excluded.sort,
    active = excluded.active, updated_at = now()
  returning * into r;
  perform public.log_admin('service_category_save', 'service_categories:' || k, to_jsonb(r));
  return r;
end $$;
revoke execute on function public.admin_save_service_category(text, text, text, text, text, text, text, int, int, boolean) from public, anon;
grant execute on function public.admin_save_service_category(text, text, text, text, text, text, text, int, int, boolean) to authenticated;

-- ลบหมวด: เฉพาะหมวดที่ไม่มีพาร์ทเนอร์ · คืน photo_path ให้หน้าเว็บลบรูปทิ้ง
create or replace function public.admin_delete_service_category(p_key text)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.service_categories;
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_delete_service_category')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if exists (select 1 from public.service_partners where service = p_key) then
    raise exception 'หมวดนี้มีพาร์ทเนอร์อยู่ ลบไม่ได้ · ถ้าไม่อยากแสดง ให้ปิดหมวดแทน'; end if;
  delete from public.service_categories where key = p_key returning * into r;
  if not found then raise exception 'ไม่พบหมวดนี้'; end if;
  update public.app_settings set partner_services_closed = array_remove(partner_services_closed, p_key) where id = true;
  perform public.log_admin('service_category_delete', 'service_categories:' || p_key, to_jsonb(r));
  return r.photo_path;
end $$;
revoke execute on function public.admin_delete_service_category(text) from public, anon;
grant execute on function public.admin_delete_service_category(text) to authenticated;

-- แอดมินแก้ข้อความราคาของพาร์ทเนอร์ (เช่น "เริ่ม 300 บาท")
create or replace function public.admin_set_partner_price(p_id bigint, p_price text)
returns void language plpgsql security definer set search_path = '' as $$
declare v text := nullif(btrim(p_price), '');
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_set_partner_price')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if length(v) > 80 then raise exception 'ข้อความราคายาวเกิน 80 ตัวอักษร'; end if;
  update public.service_partners set price_text = v where id = p_id;
  if not found then raise exception 'ไม่พบพาร์ทเนอร์'; end if;
  perform public.log_admin('service_partner_price', 'service_partners:' || p_id, jsonb_build_object('price', v));
end $$;
revoke execute on function public.admin_set_partner_price(bigint, text) from public, anon;
grant execute on function public.admin_set_partner_price(bigint, text) to authenticated;

-- แอดมินอัปโหลดรูปหมวดได้ที่ services/<key>-<เวลา>.jpg (ลบได้ตาม policy เดิมของ site-assets)
drop policy if exists "storage: admin upload service photos" on storage.objects;
create policy "storage: admin upload service photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-assets' and (select public.is_admin())
    and name ~ '^services/[a-z][a-z0-9_]{1,29}-[0-9]{10,16}\.(jpg|png|webp)$');
