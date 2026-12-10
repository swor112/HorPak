-- =====================================================================
-- หน้าข้อความที่แอดมินแก้เองได้ (เริ่มจากนโยบายความเป็นส่วนตัว)
-- ไม่มีแถว = หน้าเว็บใช้ข้อความเริ่มต้นในโค้ด (lib/privacy-default.ts)
-- =====================================================================
create table if not exists public.site_pages (
  key text primary key check (key in ('privacy')),
  body text not null check (length(body) between 1 and 100000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.site_pages enable row level security;
create policy "pages: read all" on public.site_pages for select using (true);
-- แก้ได้ทางฟังก์ชันเท่านั้น (ไม่มี policy insert/update/delete)

-- บันทึกข้อความ (p_body ว่าง = กลับไปใช้ข้อความเริ่มต้น) · เก็บข้อความเดิมในประวัติแอดมินไว้ย้อนกลับได้
create or replace function public.admin_save_page(p_key text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare old text;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_key not in ('privacy') then raise exception 'ไม่รู้จักหน้านี้'; end if;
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
