-- =====================================================================
-- พาร์ทเนอร์บริการเสริม: เพิ่มลิงก์ Facebook (ไม่บังคับ) และรูปผลงานจาก 3 เป็น 4 รูป
--   * เก็บเฉพาะลิงก์เต็มที่ขึ้นต้น https://www.facebook.com/ (หน้าเว็บแปลงให้ ดู fbUrl ใน lib/services.ts) กันลิงก์ไปเว็บอื่น
--   ลำดับ deploy: ใช้ไฟล์นี้กับฐานข้อมูลก่อน แล้วค่อยขึ้นหน้าเว็บ
-- =====================================================================
alter table public.service_partners
  add column if not exists facebook text constraint service_partners_facebook_check
    check (length(facebook) <= 300 and facebook ~ '^https://www\.facebook\.com/(profile\.php\?id=[0-9]{5,20}|[A-Za-z0-9._%/-]+)$');
grant select (facebook) on public.service_partners to anon, authenticated;

alter table public.service_partners drop constraint service_partners_work_photos_check;
alter table public.service_partners add constraint service_partners_work_photos_check check (cardinality(work_photos) <= 4);

do $do$
declare d text; r text[]; o text;
begin
  d := pg_get_functiondef('public.apply_service_partner(text,text,text,text,text[],text,text,boolean,text,text[],boolean)'::regprocedure);
  foreach r slice 1 in array array[
    ['p_name_consent boolean DEFAULT false)', 'p_name_consent boolean DEFAULT false, p_facebook text DEFAULT NULL)'],
    ['cardinality(p_work_photos) > 3 then raise exception ''ใส่รูปผลงานได้ไม่เกิน 3 รูป''', 'cardinality(p_work_photos) > 4 then raise exception ''ใส่รูปผลงานได้ไม่เกิน 4 รูป'''],
    ['  p_work_photos := coalesce(p_work_photos, ''{}'');', $q$  if length(btrim(p_facebook)) > 300 or nullif(btrim(p_facebook), '') !~ '^https://www\.facebook\.com/(profile\.php\?id=[0-9]{5,20}|[A-Za-z0-9._%/-]+)$' then raise exception 'ลิงก์ Facebook ไม่ถูกต้อง'; end if;
  p_work_photos := coalesce(p_work_photos, '{}');$q$],
    ['insert into public.service_partners (name_consent_at,', 'insert into public.service_partners (facebook, name_consent_at,'],
    ['values (case when p_name_consent', 'values (nullif(btrim(p_facebook), ''''), case when p_name_consent']
  ] loop
    o := d; d := replace(d, r[1], r[2]);
    if d = o then raise exception 'apply_service_partner: ไม่พบ %', r[1]; end if;
  end loop;
  drop function public.apply_service_partner(text, text, text, text, text[], text, text, boolean, text, text[], boolean);
  execute d;

  -- แอดมินเห็นลิงก์ Facebook ตอนตรวจใบสมัคร
  d := pg_get_functiondef('public.admin_service_partner_accounts()'::regprocedure);
  o := d; d := replace(d, 'work_photos text[])', 'work_photos text[], facebook text)');
  if d = o then raise exception 'admin_service_partner_accounts: แก้คอลัมน์ไม่ได้'; end if;
  o := d; d := replace(d, 's.shop_photo, s.work_photos', 's.shop_photo, s.work_photos, s.facebook');
  if d = o then raise exception 'admin_service_partner_accounts: แก้ select ไม่ได้'; end if;
  drop function public.admin_service_partner_accounts();
  execute d;
end $do$;
revoke execute on function public.apply_service_partner(text, text, text, text, text[], text, text, boolean, text, text[], boolean, text) from public, anon;
grant execute on function public.apply_service_partner(text, text, text, text, text[], text, text, boolean, text, text[], boolean, text) to authenticated;
revoke execute on function public.admin_service_partner_accounts() from public, anon;
grant execute on function public.admin_service_partner_accounts() to authenticated;
