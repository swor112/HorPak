-- =====================================================================
-- หน้าเงื่อนไขการใช้งาน (/terms): ให้แอดมินแก้ข้อความได้เหมือนนโยบายความเป็นส่วนตัว
-- ไม่มีแถว key = 'terms' = หน้าเว็บใช้ข้อความเริ่มต้นในโค้ด (lib/terms-default.ts)
-- =====================================================================
-- ลบ CHECK เดิมของคอลัมน์ key (ปกติชื่อ site_pages_key_check แต่หาจากระบบเผื่อชื่อต่าง)
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.site_pages'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%key%'
  loop execute format('alter table public.site_pages drop constraint %I', c); end loop;
end $$;
alter table public.site_pages add constraint site_pages_key_check check (key in ('privacy', 'terms'));

create or replace function public.admin_save_page(p_key text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare old text;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_key not in ('privacy', 'terms') then raise exception 'ไม่รู้จักหน้านี้'; end if;
  if length(coalesce(p_body, '')) > 100000 then raise exception 'ข้อความยาวเกิน 100,000 ตัวอักษร'; end if;
  select body into old from public.site_pages where key = p_key;
  if coalesce(trim(p_body), '') = '' then
    delete from public.site_pages where key = p_key;
  else
    insert into public.site_pages (key, body, updated_at, updated_by) values (p_key, p_body, now(), auth.uid())
    on conflict (key) do update set body = excluded.body, updated_at = now(), updated_by = auth.uid();
  end if;
  perform public.log_admin('page_update', p_key, jsonb_build_object('old_body', old, 'reset', coalesce(trim(p_body), '') = ''));
end $$;
revoke execute on function public.admin_save_page(text, text) from public, anon;
grant execute on function public.admin_save_page(text, text) to authenticated;
