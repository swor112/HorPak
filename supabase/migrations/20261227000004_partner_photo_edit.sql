-- =====================================================================
-- เพิ่ม/เปลี่ยน/ลบรูปพาร์ทเนอร์หลังส่งใบสมัคร: เจ้าของร้านแก้รูปร้านตัวเองได้ · แอดมินเพิ่มรูปให้ได้
--   * มีผลทันทีเหมือนรูปประกาศห้องพัก ไม่ต้องอนุมัติใหม่ · เก็บเวลาที่เจ้าของแก้รูปล่าสุดให้แอดมินเห็น (photos_changed_at)
--   * ใบสมัครที่ไม่ผ่านหรือบัญชีถูกระงับ เจ้าของแก้รูปไม่ได้
--   * ไฟล์อยู่ในโฟลเดอร์ของเจ้าของร้านเสมอ (แอดมินอัปโหลดให้ก็ตาม) จึงถูกลบพร้อมบัญชี
--   ลำดับ deploy: ใช้ไฟล์นี้กับฐานข้อมูลก่อน แล้วค่อยขึ้นหน้าเว็บ
-- =====================================================================
alter table public.service_partners add column photos_changed_at timestamptz;

-- เดิมอัปโหลดได้เฉพาะตอนเปิดรับสมัคร · คนที่มีร้านอยู่แล้วแก้รูปได้แม้ปิดรับสมัคร
create or replace function public.partner_photo_upload_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select (coalesce((select partner_signup_open from public.app_settings limit 1), false)
      or exists (select 1 from public.service_partners where owner_id = auth.uid() and review_status <> 'rejected'))
    and exists (select 1 from public.profiles where id = auth.uid() and terms_accepted_at is not null)
    and (select count(*) from storage.objects where bucket_id = 'room-photos' and name like auth.uid()::text || '/partner-%') < 32;
$$;

-- เพิ่มรูป 1 รูป (p_slot: shop = หน้าร้าน ใส่ทับรูปเดิม, work = ผลงาน) · คืน path รูปเดิมที่ถูกแทน ให้หน้าเว็บลบไฟล์ต่อ
create or replace function public.add_partner_photo(p_id bigint, p_slot text, p_path text)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); adm boolean := public.is_admin(); sp public.service_partners; mine boolean;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  select * into sp from public.service_partners where id = p_id for update;
  mine := coalesce(sp.owner_id = uid, false);
  if sp.id is null or not (adm or mine) then raise exception 'ไม่พบร้านนี้ หรือคุณไม่ใช่เจ้าของร้าน'; end if;
  if not adm and public.is_banned() then raise exception 'บัญชีถูกระงับ'; end if;
  if not adm and sp.review_status = 'rejected' then raise exception 'ใบสมัครนี้ไม่ผ่าน แก้รูปไม่ได้'; end if;
  if p_slot is null or p_slot not in ('shop', 'work') then raise exception 'ประเภทรูปไม่ถูกต้อง'; end if;
  if p_slot = 'work' and cardinality(sp.work_photos) >= 4 then raise exception 'ใส่รูปผลงานได้ไม่เกิน 4 รูป'; end if;
  if p_path is null or p_path !~ ('^' || coalesce(sp.owner_id, uid)::text || '/partner-[0-9]{10,16}-[0-9]\.jpg$')
     or not exists (select 1 from storage.objects ob where ob.bucket_id = 'room-photos' and ob.name = p_path)
     or exists (select 1 from public.service_partners x where x.shop_photo = p_path or p_path = any (x.work_photos)) then
    raise exception 'รูปไม่ถูกต้อง ลองเลือกรูปใหม่'; end if;
  update public.service_partners set
      shop_photo = case when p_slot = 'shop' then p_path else shop_photo end,
      work_photos = case when p_slot = 'work' then work_photos || p_path else work_photos end,
      photos_changed_at = case when mine then now() else photos_changed_at end
    where id = p_id;
  if not mine then perform public.log_admin('service_partner_photo_add', 'service_partners:' || p_id, jsonb_build_object('path', p_path, 'slot', p_slot)); end if;
  return case when p_slot = 'shop' then sp.shop_photo end;
end $$;
revoke execute on function public.add_partner_photo(bigint, text, text) from public, anon;
grant execute on function public.add_partner_photo(bigint, text, text) to authenticated;

-- เจ้าของเอารูปร้านตัวเองออก (แอดมินใช้ admin_remove_partner_photo เดิม)
create or replace function public.remove_my_partner_photo(p_id bigint, p_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีถูกระงับ'; end if;
  update public.service_partners set shop_photo = nullif(shop_photo, p_path), work_photos = array_remove(work_photos, p_path), photos_changed_at = now()
    where id = p_id and owner_id = auth.uid() and review_status <> 'rejected' and (shop_photo = p_path or p_path = any (work_photos));
  if not found then raise exception 'ไม่พบรูปนี้'; end if;
end $$;
revoke execute on function public.remove_my_partner_photo(bigint, text) from public, anon;
grant execute on function public.remove_my_partner_photo(bigint, text) to authenticated;

drop function public.my_service_partners();
create function public.my_service_partners()
returns table (id bigint, service text, name text, zones text[], phone text, line_id text, price_text text, active boolean, applied_at timestamptz,
  review_status text, reject_reason text, shop_photo text, work_photos text[])
language sql stable security definer set search_path = '' as $$
  select id, service, name, zones, phone, line_id, price_text, active, applied_at, review_status, reject_reason, shop_photo, work_photos
  from public.service_partners where owner_id = auth.uid() order by id;
$$;
revoke execute on function public.my_service_partners() from public, anon;
grant execute on function public.my_service_partners() to authenticated;

do $do$
declare d text; o text;
begin
  d := pg_get_functiondef('public.admin_service_partner_accounts()'::regprocedure);
  o := d; d := replace(d, 'facebook text)', 'facebook text, photos_changed_at timestamptz)');
  if d = o then raise exception 'admin_service_partner_accounts: แก้คอลัมน์ไม่ได้'; end if;
  o := d; d := replace(d, 's.work_photos, s.facebook', 's.work_photos, s.facebook, s.photos_changed_at');
  if d = o then raise exception 'admin_service_partner_accounts: แก้ select ไม่ได้'; end if;
  drop function public.admin_service_partner_accounts();
  execute d;
end $do$;
revoke execute on function public.admin_service_partner_accounts() from public, anon;
grant execute on function public.admin_service_partner_accounts() to authenticated;
