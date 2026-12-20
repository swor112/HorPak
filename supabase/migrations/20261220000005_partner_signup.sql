-- =====================================================================
-- พาร์ทเนอร์บริการเสริมสมัครเองได้ + ต้องยืนยันตัวตนก่อนขึ้นหน้า /services
--   1) app_settings.partner_signup_open: แอดมินเปิด/ปิดรับสมัครได้ (ค่าเริ่มต้น = ปิด)
--      partner_services_closed / partner_zones_closed: ปิดรับสมัครรายบริการ / รายโซน (ว่าง = เปิดทั้งหมด)
--   2) service_partners.owner_id: บัญชีของพาร์ทเนอร์ (แถวที่แอดมินเพิ่มเองไม่มี = เปิดแสดงไม่ได้)
--      เปิดแสดง (active) ได้เฉพาะเมื่อเจ้าของบัญชียืนยันตัวตนผ่านแล้วและไม่ถูกระงับ
--      ตรวจทั้งตอนบันทึก (trigger) และตอนอ่าน (policy) → ถ้าภายหลังบัญชีถูกระงับ พาร์ทเนอร์หายจากหน้าเว็บเอง
--   3) ยืนยันตัวตนประเภท 'partner': รูปบัตร + รูปคู่บัตร ไม่ต้องมีเอกสารความเป็นเจ้าของ
--   4) apply_service_partner(): ผู้ใช้ที่ยืนยันตัวตนแล้วส่งใบสมัคร (review_status = pending, ซ่อนไว้)
--      my_service_partners(): ดูใบสมัครของตัวเอง + ผลการตรวจ
--   5) admin_review_service_partner(): แอดมินตรวจใบสมัคร อนุมัติ / ไม่อนุมัติ (มีเหตุผล) / ซ่อน / แสดง
--      แจ้งผลให้พาร์ทเนอร์ทางข้อความทีมงาน · admin_service_partner_accounts(): รายการพร้อมข้อมูลบัญชี
--   เว็บไม่เก็บค่าบริการจากพาร์ทเนอร์ (เหมือนเดิม)
-- =====================================================================

-- ---------- 1) เปิด/ปิดรับสมัคร ----------
alter table public.app_settings add column if not exists partner_signup_open boolean not null default false;
-- อ่านได้รายคอลัมน์ (หน้าเว็บอ่าน app_settings ด้วย select *)
alter table public.app_settings add column if not exists partner_services_closed text[] not null default '{}';
alter table public.app_settings add column if not exists partner_zones_closed text[] not null default '{}';
grant select (partner_signup_open, partner_services_closed, partner_zones_closed) on public.app_settings to anon, authenticated;

-- ตั้งค่ารับสมัครทั้งหมดในครั้งเดียว: เปิด/ปิดรวม + บริการที่ปิด + โซนที่ปิด
create or replace function public.admin_set_partner_signup(p_open boolean, p_services_closed text[], p_zones_closed text[])
returns boolean language plpgsql security definer set search_path = '' as $$
declare sc text[]; zc text[];
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_open is null then raise exception 'ระบุเปิดหรือปิดรับสมัคร'; end if;
  sc := coalesce((select array_agg(distinct x order by x) from unnest(coalesce(p_services_closed, '{}')) x), '{}');
  zc := coalesce((select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(p_zones_closed, '{}')) x where coalesce(btrim(x), '') <> ''), '{}');
  if exists (select 1 from unnest(sc) x where x not in ('move', 'clean', 'laundry')) then raise exception 'บริการไม่ถูกต้อง'; end if;
  if cardinality(zc) > 100 or exists (select 1 from unnest(zc) x where length(x) > 40) then raise exception 'โซนไม่ถูกต้อง'; end if;
  update public.app_settings set partner_signup_open = p_open, partner_services_closed = sc, partner_zones_closed = zc where id = true;
  perform public.log_admin('partner_signup_config', 'app_settings', jsonb_build_object('open', p_open, 'services_closed', sc, 'zones_closed', zc));
  return p_open;
end $$;
revoke execute on function public.admin_set_partner_signup(boolean, text[], text[]) from public, anon;
grant execute on function public.admin_set_partner_signup(boolean, text[], text[]) to authenticated;

-- ---------- 2) เจ้าของบัญชีของพาร์ทเนอร์ ----------
alter table public.service_partners add column if not exists owner_id uuid references public.profiles (id) on delete set null;
alter table public.service_partners add column if not exists applied_at timestamptz;
-- ผลตรวจใบสมัคร (แถวที่มีอยู่ก่อนหน้านี้ = แอดมินเพิ่มเอง นับว่าอนุมัติแล้ว)
alter table public.service_partners add column if not exists review_status text not null default 'approved'
  check (review_status in ('pending', 'approved', 'rejected'));
alter table public.service_partners alter column review_status set default 'pending';
alter table public.service_partners add column if not exists reject_reason text check (length(reject_reason) <= 300);
alter table public.service_partners add column if not exists reviewed_at timestamptz;
create index if not exists service_partners_owner_idx on public.service_partners (owner_id);

-- บัญชีนี้ยืนยันตัวตนผ่านและไม่ถูกระงับ (security definer: policy ของคนทั่วไปอ่าน profiles ไม่ได้)
create or replace function public.partner_owner_verified(p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_owner and verify_status = 'approved' and banned_at is null);
$$;
revoke execute on function public.partner_owner_verified(uuid) from public;
grant execute on function public.partner_owner_verified(uuid) to anon, authenticated;

drop policy if exists "service_partners: read active" on public.service_partners;
create policy "service_partners: read active" on public.service_partners for select
  using ((active and public.partner_owner_verified(owner_id)) or (select public.is_admin()));

create or replace function public.guard_service_partner_active()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.active and not public.partner_owner_verified(new.owner_id) then
    raise exception 'เปิดแสดงได้เฉพาะพาร์ทเนอร์ที่สมัครผ่านหน้าเว็บและยืนยันตัวตนผ่านแล้ว';
  end if;
  if new.active and new.review_status <> 'approved' then
    raise exception 'อนุมัติใบสมัครก่อน ถึงจะเปิดแสดงได้';
  end if;
  -- เจ้าของบัญชีและวันที่สมัครเปลี่ยนไม่ได้หลังสมัคร
  if tg_op = 'UPDATE' and (new.owner_id is distinct from old.owner_id or new.applied_at is distinct from old.applied_at) then
    raise exception 'เปลี่ยนเจ้าของบัญชีของพาร์ทเนอร์ไม่ได้';
  end if;
  return new;
end $$;
revoke execute on function public.guard_service_partner_active() from public, anon, authenticated;
drop trigger if exists service_partners_active_guard on public.service_partners;
create trigger service_partners_active_guard before insert or update on public.service_partners
  for each row execute function public.guard_service_partner_active();

-- ---------- 3) ยืนยันตัวตนประเภทพาร์ทเนอร์ ----------
alter table public.verifications drop constraint if exists verifications_kind_check;
alter table public.verifications add constraint verifications_kind_check check (kind in ('rent', 'resale', 'partner'));

-- เนื้อเดิมจาก 20261219000002 · เพิ่ม 'partner' (ไม่มีเอกสาร)
create or replace function public.submit_verification(
  p_kind text, p_full_name text, p_phone text, p_line text, p_code text,
  p_selfie_path text, p_card_path text, p_doc_path text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); vid bigint; st text; srv_code text; n int;
  pat text;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  select verify_status, verify_code into st, srv_code from public.profiles where id = uid;
  if st in ('pending', 'approved') then raise exception 'ส่งข้อมูลแล้ว หรือยืนยันตัวตนแล้ว'; end if;
  if srv_code is null then raise exception 'กรุณาโหลดหน้ายืนยันตัวตนใหม่เพื่อรับรหัส'; end if;
  select count(*) into n from public.verifications where user_id = uid and submitted_at > now() - interval '24 hours';
  if n >= 3 then raise exception 'ส่งยืนยันตัวตนได้สูงสุด 3 ครั้งต่อวัน'; end if;
  if coalesce(trim(p_full_name), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_line), '') = '' then
    raise exception 'กรุณากรอกชื่อ เบอร์โทร และ LINE ID';
  end if;
  if length(trim(p_full_name)) > 120 then raise exception 'ชื่อ-นามสกุลยาวเกิน 120 ตัวอักษร'; end if;
  if length(trim(p_phone)) > 20 or regexp_replace(trim(p_phone), '[^0-9]', '', 'g') !~ '^0[0-9]{8,9}$' then
    raise exception 'เบอร์โทรต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0';
  end if;
  if length(trim(p_line)) > 50 then raise exception 'LINE ID ต้องมี 1–50 ตัวอักษร'; end if;
  pat := '^' || uid::text || '/[A-Za-z0-9_-]{1,200}\.(jpe?g|png|webp|pdf)$';
  if p_selfie_path is null or p_selfie_path !~ pat
     or p_card_path is null or p_card_path !~ pat
     or (p_doc_path is not null and p_doc_path !~ pat) then
    raise exception 'ไฟล์ไม่ถูกต้อง';
  end if;
  if coalesce(p_kind, '') not in ('rent', 'resale', 'partner') then raise exception 'ประเภทไม่ถูกต้อง'; end if;
  if p_kind = 'resale' and p_doc_path is null then raise exception 'กรุณาแนบสัญญาเช่า'; end if;
  if p_kind = 'partner' then p_doc_path := null; end if;
  insert into public.verifications (user_id, kind, full_name, phone, line_id, code, selfie_path, card_path, doc_path)
  values (uid, p_kind, trim(p_full_name), trim(p_phone), trim(p_line), srv_code, p_selfie_path, p_card_path, p_doc_path)
  returning id into vid;
  update public.profiles set verify_status = 'pending', phone = trim(p_phone), line_id = trim(p_line),
    verify_code = null, verify_code_at = null where id = uid;
  return vid;
end $$;
revoke execute on function public.submit_verification(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_verification(text, text, text, text, text, text, text, text) to authenticated;

-- ---------- 4) สมัครเป็นพาร์ทเนอร์ ----------
create or replace function public.apply_service_partner(
  p_service text, p_name text, p_detail text, p_price text, p_zones text[], p_phone text, p_line text, p_consent boolean)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); z text[]; pid bigint; st public.app_settings;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  select * into st from public.app_settings limit 1;
  if not coalesce(st.partner_signup_open, false) then raise exception 'ตอนนี้ปิดรับสมัครพาร์ทเนอร์ชั่วคราว'; end if;
  if not public.partner_owner_verified(uid) then raise exception 'ยืนยันตัวตนให้ผ่านก่อนสมัครเป็นพาร์ทเนอร์'; end if;
  if coalesce(p_service, '') not in ('move', 'clean', 'laundry') then raise exception 'เลือกประเภทบริการ'; end if;
  if p_service = any (st.partner_services_closed) then raise exception 'บริการนี้ปิดรับสมัครชั่วคราว'; end if;
  -- ไม่ผ่านแล้วสมัครใหม่ได้ · ที่รอตรวจหรืออนุมัติแล้วสมัครซ้ำไม่ได้
  if exists (select 1 from public.service_partners where owner_id = uid and service = p_service and review_status <> 'rejected') then
    raise exception 'คุณสมัครบริการนี้ไว้แล้ว แก้ไขข้อมูลได้โดยติดต่อทีมงาน'; end if;
  if not coalesce(p_consent, false) then raise exception 'ต้องยินยอมให้แสดงชื่อ เบอร์ และ LINE บนหน้าบริการเสริม'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'ใส่ชื่อร้านหรือชื่อที่ใช้รับงาน'; end if;
  if length(btrim(p_name)) > 80 then raise exception 'ชื่อยาวเกิน 80 ตัวอักษร'; end if;
  if length(btrim(p_detail)) > 500 then raise exception 'รายละเอียดยาวเกิน 500 ตัวอักษร'; end if;
  if length(btrim(p_price)) > 80 then raise exception 'ข้อความราคายาวเกิน 80 ตัวอักษร'; end if;
  z := (select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(p_zones, '{}')) x where coalesce(btrim(x), '') <> '');
  if z is null then raise exception 'เลือกโซนที่ให้บริการอย่างน้อย 1 โซน'; end if;
  if cardinality(z) > 20 or exists (select 1 from unnest(z) x where length(x) > 40) then raise exception 'โซนไม่ถูกต้อง'; end if;
  if z && st.partner_zones_closed then raise exception 'มีโซนที่ปิดรับสมัครอยู่ เลือกเฉพาะโซนที่เปิดรับ'; end if;
  if nullif(btrim(p_phone), '') is null and nullif(btrim(p_line), '') is null then raise exception 'ใส่เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง'; end if;
  if nullif(btrim(p_phone), '') !~ '^[0-9+\- ]{6,20}$'
     or regexp_replace(nullif(btrim(p_phone), ''), '[^0-9]', '', 'g') !~ '^[0-9]{6,15}$' then raise exception 'เบอร์โทรไม่ถูกต้อง'; end if;
  if nullif(btrim(p_line), '') !~ '^@?[A-Za-z0-9._\-]{1,40}$' then raise exception 'LINE ID ไม่ถูกต้อง'; end if;
  insert into public.service_partners (service, name, detail, price_text, zones, phone, line_id, sort, active, consent_at, consent_by, owner_id, applied_at, review_status)
  values (p_service, btrim(p_name), nullif(btrim(p_detail), ''), nullif(btrim(p_price), ''), z,
          nullif(btrim(p_phone), ''), nullif(btrim(p_line), ''), 100, false, now(), uid, uid, now(), 'pending')
  returning id into pid;
  return pid;
end $$;
revoke execute on function public.apply_service_partner(text, text, text, text, text[], text, text, boolean) from public, anon;
grant execute on function public.apply_service_partner(text, text, text, text, text[], text, text, boolean) to authenticated;

create or replace function public.my_service_partners()
returns table (id bigint, service text, name text, zones text[], phone text, line_id text, price_text text, active boolean, applied_at timestamptz,
  review_status text, reject_reason text)
language sql stable security definer set search_path = '' as $$
  select id, service, name, zones, phone, line_id, price_text, active, applied_at, review_status, reject_reason
  from public.service_partners where owner_id = auth.uid() order by id;
$$;
revoke execute on function public.my_service_partners() from public, anon;
grant execute on function public.my_service_partners() to authenticated;

-- แอดมิน > บริการเสริม: ใบสมัคร/พาร์ทเนอร์ทั้งหมด พร้อมข้อมูลบัญชีและการยืนยันตัวตน
create or replace function public.admin_service_partner_accounts()
returns table (id bigint, service text, name text, detail text, price_text text, zones text[], phone text, line_id text, sort int,
  active boolean, consent_at timestamptz, applied_at timestamptz, review_status text, reject_reason text, reviewed_at timestamptz,
  owner_id uuid, verified_name text, verify_status text, banned boolean, owner_phone text, owner_line text, verified_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  return query select s.id, s.service, s.name, s.detail, s.price_text, s.zones, s.phone, s.line_id, s.sort,
      s.active, s.consent_at, s.applied_at, s.review_status, s.reject_reason, s.reviewed_at,
      s.owner_id, p.verified_name, p.verify_status, p.banned_at is not null, p.phone, p.line_id,
      (select max(v.reviewed_at) from public.verifications v where v.user_id = s.owner_id and v.status = 'approved')
    from public.service_partners s left join public.profiles p on p.id = s.owner_id
    order by (s.review_status = 'pending') desc, s.service, s.sort, s.id;
end $$;
revoke execute on function public.admin_service_partner_accounts() from public, anon;
grant execute on function public.admin_service_partner_accounts() to authenticated;

-- ---------- 5) ตรวจใบสมัคร / จัดการพาร์ทเนอร์ ----------
--   approve = อนุมัติ + เปิดแสดง · reject = ไม่อนุมัติ (ต้องมีเหตุผล) · hide / show = ซ่อน / แสดงรายที่อนุมัติแล้ว
create or replace function public.admin_review_service_partner(p_id bigint, p_action text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare sp public.service_partners; why text := nullif(btrim(p_reason), ''); svc text;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select * into sp from public.service_partners where id = p_id for update;
  if not found then raise exception 'ไม่พบพาร์ทเนอร์'; end if;
  svc := case sp.service when 'move' then 'รับย้ายหอ' when 'clean' then 'ทำความสะอาดห้อง' else 'รับซักผ้า' end;
  if p_action = 'approve' then
    if not public.partner_owner_verified(sp.owner_id) then raise exception 'เจ้าของบัญชียังไม่ได้ยืนยันตัวตน หรือถูกระงับ อนุมัติไม่ได้'; end if;
    if sp.consent_at is null then raise exception 'พาร์ทเนอร์ยังไม่ได้ยินยอมให้แสดงข้อมูล'; end if;
    update public.service_partners set review_status = 'approved', active = true, reject_reason = null, reviewed_at = now() where id = p_id;
    insert into public.support_messages (user_id, from_admin, body, read_by_admin)
    values (sp.owner_id, true, 'ใบสมัครพาร์ทเนอร์ ' || svc || ' "' || sp.name || '" ผ่านการตรวจแล้ว ตอนนี้แสดงที่หน้าบริการเสริมแล้ว', true);
  elsif p_action = 'reject' then
    if why is null then raise exception 'ใส่เหตุผลที่ไม่อนุมัติ'; end if;
    if length(why) > 300 then raise exception 'เหตุผลยาวเกิน 300 ตัวอักษร'; end if;
    update public.service_partners set review_status = 'rejected', active = false, reject_reason = why, reviewed_at = now() where id = p_id;
    if sp.owner_id is not null then
      insert into public.support_messages (user_id, from_admin, body, read_by_admin)
      values (sp.owner_id, true, 'ใบสมัครพาร์ทเนอร์ ' || svc || ' "' || sp.name || '" ยังไม่ผ่าน: ' || why || ' · แก้ไขแล้วสมัครใหม่ได้ที่หน้าสมัครพาร์ทเนอร์', true);
    end if;
  elsif p_action = 'hide' then
    update public.service_partners set active = false where id = p_id;
  elsif p_action = 'show' then
    if sp.review_status <> 'approved' then raise exception 'อนุมัติใบสมัครก่อน ถึงจะเปิดแสดงได้'; end if;
    update public.service_partners set active = true where id = p_id;
  else
    raise exception 'คำสั่งไม่ถูกต้อง';
  end if;
  perform public.log_admin('service_partner_' || p_action, 'service_partners:' || p_id, jsonb_build_object('reason', why));
end $$;
revoke execute on function public.admin_review_service_partner(bigint, text, text) from public, anon;
grant execute on function public.admin_review_service_partner(bigint, text, text) to authenticated;
