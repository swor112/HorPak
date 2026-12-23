-- =====================================================================
-- รูปของพาร์ทเนอร์บริการเสริม: รูปหน้าร้าน 1 รูป + รูปผลงานไม่เกิน 3 รูป (ไม่บังคับ)
--   * เก็บใน bucket room-photos (สาธารณะ รูปเท่านั้น ไม่เกิน 200 KB) ที่ <uid>/partner-<เวลา>-<ลำดับ>.jpg
--     จึงถูกลบพร้อมบัญชี (pdpa) และเข้าไฟล์สำรองอยู่แล้ว
--   * ใบสมัครส่งก่อนยืนยันตัวตน จึงอนุญาตให้อัปโหลดเฉพาะชื่อไฟล์แบบนี้ ไม่เกิน 32 รูปต่อบัญชี
--   * รูปที่ใบสมัครใช้อยู่ เจ้าของลบเองไม่ได้ กันสลับรูปหลังแอดมินอนุมัติ · แอดมินลบทีละรูปได้
-- =====================================================================
alter table public.service_partners
  add column if not exists shop_photo text check (length(shop_photo) <= 200),
  add column if not exists work_photos text[] not null default '{}' check (cardinality(work_photos) <= 3);
grant select (shop_photo, work_photos) on public.service_partners to anon, authenticated;

create or replace function public.partner_photo_used(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.service_partners
    where owner_id = auth.uid() and review_status <> 'rejected' and (shop_photo = p_path or p_path = any (work_photos)));
$$;
revoke execute on function public.partner_photo_used(text) from public, anon;
grant execute on function public.partner_photo_used(text) to authenticated;

create or replace function public.partner_photo_upload_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select partner_signup_open from public.app_settings limit 1), false)
    and exists (select 1 from public.profiles where id = auth.uid() and terms_accepted_at is not null)
    and (select count(*) from storage.objects where bucket_id = 'room-photos' and name like auth.uid()::text || '/partner-%') < 32;
$$;
revoke execute on function public.partner_photo_upload_ok() from public, anon;
grant execute on function public.partner_photo_upload_ok() to authenticated;

drop policy if exists "storage: partner photos upload" on storage.objects;
create policy "storage: partner photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'room-photos' and not (select public.is_banned())
    and name ~ ('^' || (select auth.uid())::text || '/partner-[0-9]{10,16}-[0-9]\.jpg$')
    and public.partner_photo_upload_ok());

drop policy "storage: delete own photos or admin" on storage.objects;
create policy "storage: delete own photos or admin" on storage.objects for delete to authenticated
  using ((bucket_id = 'room-photos' and ((select public.is_admin())
      or ((storage.foldername(name))[1] = (select auth.uid())::text and not public.partner_photo_used(name))))
    or (bucket_id in ('id-verification', 'slips') and (select public.is_admin())));

-- ใบสมัครรับรูปเพิ่ม 2 ช่อง (มีค่าเริ่มต้น หน้าเว็บรุ่นเดิมยังสมัครได้ระหว่างอัปเดต)
do $do$
declare d text; n text; o text;
begin
  d := pg_get_functiondef('public.apply_service_partner(text,text,text,text,text[],text,text,boolean)'::regprocedure);
  n := replace(d, 'p_consent boolean)', 'p_consent boolean, p_shop_photo text DEFAULT NULL, p_work_photos text[] DEFAULT ''{}'')');
  if n = d then raise exception 'apply_service_partner: แก้พารามิเตอร์ไม่ได้'; end if;
  o := n;
  n := replace(n, 'insert into public.service_partners (service,', $q$p_work_photos := coalesce(p_work_photos, '{}');
  if cardinality(p_work_photos) > 3 then raise exception 'ใส่รูปผลงานได้ไม่เกิน 3 รูป'; end if;
  if exists (select 1 from unnest(p_work_photos || p_shop_photo) x where x is not null group by x having count(*) > 1)
     or array_position(p_work_photos, null) is not null
     or exists (select 1 from unnest(p_work_photos || p_shop_photo) x where x is not null and (
       x !~ ('^' || uid::text || '/partner-[0-9]{10,16}-[0-9]\.jpg$')
       or not exists (select 1 from storage.objects ob where ob.bucket_id = 'room-photos' and ob.name = x)
       or exists (select 1 from public.service_partners sp where sp.shop_photo = x or x = any (sp.work_photos)))) then
    raise exception 'รูปไม่ถูกต้อง ลองเลือกรูปใหม่'; end if;
  insert into public.service_partners (shop_photo, work_photos, service,$q$);
  if n = o then raise exception 'apply_service_partner: ไม่พบบรรทัด insert'; end if;
  o := n;
  n := replace(n, 'values (p_service,', 'values (p_shop_photo, p_work_photos, p_service,');
  if n = o then raise exception 'apply_service_partner: ไม่พบบรรทัด values'; end if;
  drop function public.apply_service_partner(text, text, text, text, text[], text, text, boolean);
  execute n;
end $do$;
revoke execute on function public.apply_service_partner(text, text, text, text, text[], text, text, boolean, text, text[]) from public, anon;
grant execute on function public.apply_service_partner(text, text, text, text, text[], text, text, boolean, text, text[]) to authenticated;

drop function public.admin_service_partner_accounts();
create function public.admin_service_partner_accounts()
returns table (id bigint, service text, name text, detail text, price_text text, zones text[], phone text, line_id text, sort int,
  active boolean, consent_at timestamptz, applied_at timestamptz, review_status text, reject_reason text, reviewed_at timestamptz,
  owner_id uuid, verified_name text, verify_status text, banned boolean, owner_phone text, owner_line text, verified_at timestamptz,
  shop_photo text, work_photos text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_service_partner_accounts')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  return query select s.id, s.service, s.name, s.detail, s.price_text, s.zones, s.phone, s.line_id, s.sort,
      s.active, s.consent_at, s.applied_at, s.review_status, s.reject_reason, s.reviewed_at,
      s.owner_id, p.verified_name, p.verify_status, p.banned_at is not null, p.phone, p.line_id,
      (select max(v.reviewed_at) from public.verifications v where v.user_id = s.owner_id and v.status = 'approved'),
      s.shop_photo, s.work_photos
    from public.service_partners s left join public.profiles p on p.id = s.owner_id
    order by (s.review_status = 'pending') desc, s.service, s.sort, s.id;
end $$;
revoke execute on function public.admin_service_partner_accounts() from public, anon;
grant execute on function public.admin_service_partner_accounts() to authenticated;

-- แอดมินเอารูปที่ไม่เหมาะออก (หน้าเว็บลบไฟล์ใน storage ต่อ)
create or replace function public.admin_remove_partner_photo(p_id bigint, p_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_remove_partner_photo')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  update public.service_partners set shop_photo = nullif(shop_photo, p_path), work_photos = array_remove(work_photos, p_path)
    where id = p_id and (shop_photo = p_path or p_path = any (work_photos));
  if not found then raise exception 'ไม่พบรูปนี้'; end if;
  perform public.log_admin('service_partner_photo_remove', 'service_partners:' || p_id, jsonb_build_object('path', p_path));
end $$;
revoke execute on function public.admin_remove_partner_photo(bigint, text) from public, anon;
grant execute on function public.admin_remove_partner_photo(bigint, text) to authenticated;

-- ไฟล์ข้อมูลส่วนบุคคลที่ผู้ใช้ขอ (PDPA): เดิมไม่มีข้อมูลพาร์ทเนอร์ เติมให้ครบรวมรูป
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_export_user(uuid)'::regprocedure);
  if position('''service_partners''' in d) = 0 then
    n := replace(d, '''requests_made'', (select', '''service_partners'', (select coalesce(jsonb_agg(to_jsonb(sp) - ''consent_by'' order by sp.id), ''[]'') from public.service_partners sp where sp.owner_id = p_user),
    ''requests_made'', (select');
    if n = d then raise exception 'admin_export_user: ไม่พบบรรทัดที่ต้องแก้'; end if;
    execute n;
  end if;
end $do$;

-- แก้บั๊กเดิม: แอดมินไม่มีสิทธิ์ SELECT ใน bucket สาธารณะ คำสั่งลบไฟล์จึงไม่เจอไฟล์และเงียบไป
-- (ลบประกาศถาวร เปลี่ยนรูปหมวด/รูปหน้าแรก แล้วไฟล์เก่ายังเปิดได้) · ไฟล์ใน 2 bucket นี้เปิดดูสาธารณะอยู่แล้ว
drop policy if exists "storage: admin list public photos" on storage.objects;
create policy "storage: admin list public photos" on storage.objects for select to authenticated
  using (bucket_id in ('room-photos', 'site-assets') and (select public.is_admin()));
