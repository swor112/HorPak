-- =====================================================================
-- หน้าตาเว็บที่แอดมินแก้เองได้: สีหลัก, รูปหน้าแรก, หัวข้อและคำโปรยหน้าแรก
-- ค่า null = ใช้ค่าเริ่มต้นในโค้ด (lib/theme.ts)
-- =====================================================================

create table public.site_theme (
  id boolean primary key default true check (id),
  primary_color text not null default '#1a5fd0',
  hero_title text,
  hero_sub text,
  hero_path text,
  updated_at timestamptz not null default now(),
  -- ค่าเหล่านี้ถูกใส่ลงใน CSS ของทุกหน้า จึงจำกัดรูปแบบให้แคบที่สุด
  constraint site_theme_color check (primary_color ~ '^#[0-9a-f]{6}$'),
  constraint site_theme_title check (hero_title is null or length(trim(hero_title)) between 1 and 80),
  constraint site_theme_sub check (hero_sub is null or length(hero_sub) <= 200),
  constraint site_theme_hero check (hero_path is null or hero_path ~ '^site/hero-[0-9]{10,16}\.(jpg|png|webp)$')
);
insert into public.site_theme default values;

alter table public.site_theme enable row level security;
create policy "theme: read all" on public.site_theme for select using (true);
-- แก้ได้ทางฟังก์ชัน admin_update_theme เท่านั้น (ไม่มี policy update/insert/delete)

create or replace function public.admin_update_theme(p_color text, p_title text, p_sub text, p_hero_path text)
returns public.site_theme language plpgsql security definer set search_path = '' as $$
declare o public.site_theme; n public.site_theme;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select * into o from public.site_theme limit 1;
  begin
    update public.site_theme set
      primary_color = lower(trim(p_color)),
      hero_title = nullif(trim(p_title), ''),
      hero_sub = nullif(trim(p_sub), ''),
      hero_path = nullif(trim(p_hero_path), ''),
      updated_at = now()
    where id = true
    returning * into n;
  exception
    when check_violation then raise exception 'ค่าไม่ถูกต้อง (สีต้องเป็นรหัสเช่น #1a5fd0, หัวข้อไม่เกิน 80 ตัวอักษร, คำโปรยไม่เกิน 200 ตัวอักษร)';
  end;
  perform public.log_admin('theme_update', 'site_theme', jsonb_build_object('old', to_jsonb(o), 'new', to_jsonb(n)));
  return n;
end $$;
revoke execute on function public.admin_update_theme(text, text, text, text) from public, anon;
grant execute on function public.admin_update_theme(text, text, text, text) to authenticated;

-- ที่เก็บรูปของเว็บ (รูปหน้าแรก): ทุกคนดูได้ · แอดมินเท่านั้นที่อัปโหลด/ลบ
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('site-assets', 'site-assets', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "storage: admin upload site assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-assets' and (select public.is_admin())
    and name ~ '^site/hero-[0-9]{10,16}\.(jpg|png|webp)$');
create policy "storage: admin delete site assets" on storage.objects for delete to authenticated
  using (bucket_id = 'site-assets' and (select public.is_admin()));
