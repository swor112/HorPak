-- =====================================================================
-- แอดมินแก้ข้อมูลพาร์ทเนอร์ที่ลูกค้าเห็นได้ทุกช่อง (บริการ ชื่อร้าน รายละเอียด ราคา โซน เบอร์ LINE Facebook)
--   * ไม่แตะสถานะอนุมัติ/ซ่อน ความยินยอม เจ้าของบัญชี และรูป (มีคำสั่งของตัวเองอยู่แล้ว)
--   * ประวัติแอดมินเก็บแค่ชื่อช่องที่แก้ ไม่เก็บเบอร์/LINE
--   ลำดับ deploy: ใช้ไฟล์นี้กับฐานข้อมูลก่อน แล้วค่อยขึ้นหน้าเว็บ
-- =====================================================================
create or replace function public.admin_edit_service_partner(p_id bigint, p_service text, p_name text, p_detail text, p_price text,
  p_zones text[], p_phone text, p_line text, p_facebook text)
returns void language plpgsql security definer set search_path to '' as $$
declare old public.service_partners; r public.service_partners; z text[]; changed text[];
  v_phone text := nullif(btrim(p_phone), ''); v_line text := nullif(btrim(p_line), ''); v_fb text := nullif(btrim(p_facebook), '');
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_edit_service_partner')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  z := (select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(p_zones, '{}')) x where coalesce(btrim(x), '') <> '');
  if z is null then raise exception 'เลือกโซนที่ให้บริการอย่างน้อย 1 โซน'; end if;
  if cardinality(z) > 20 or exists (select 1 from unnest(z) x where length(x) > 40) then raise exception 'โซนไม่ถูกต้อง'; end if;
  if not exists (select 1 from public.service_categories c where c.key = coalesce(p_service, '')) then raise exception 'เลือกประเภทบริการ'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'ใส่ชื่อพาร์ทเนอร์'; end if;
  if length(btrim(p_name)) > 80 then raise exception 'ชื่อพาร์ทเนอร์ยาวเกิน 80 ตัวอักษร'; end if;
  if length(btrim(p_detail)) > 500 then raise exception 'รายละเอียดยาวเกิน 500 ตัวอักษร'; end if;
  if length(btrim(p_price)) > 80 then raise exception 'ข้อความราคายาวเกิน 80 ตัวอักษร'; end if;
  if v_phone is null and v_line is null then raise exception 'ใส่เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง'; end if;
  if v_phone !~ '^[0-9+\- ]{6,20}$' or regexp_replace(v_phone, '[^0-9]', '', 'g') !~ '^[0-9]{6,15}$' then raise exception 'เบอร์โทรไม่ถูกต้อง'; end if;
  if v_line !~ '^@?[A-Za-z0-9._\-]{1,40}$' then raise exception 'LINE ID ไม่ถูกต้อง'; end if;
  if length(v_fb) > 300 or v_fb !~ '^https://www\.facebook\.com/(profile\.php\?id=[0-9]{5,20}|[A-Za-z0-9._%/-]+)$' then raise exception 'ลิงก์ Facebook ไม่ถูกต้อง'; end if;

  select * into old from public.service_partners where id = p_id for update;
  if not found then raise exception 'ไม่พบพาร์ทเนอร์นี้'; end if;
  update public.service_partners set service = p_service, name = btrim(p_name), detail = nullif(btrim(p_detail), ''),
    price_text = nullif(btrim(p_price), ''), zones = z, phone = v_phone, line_id = v_line, facebook = v_fb
  where id = p_id returning * into r;
  changed := array(select n.key from jsonb_each(to_jsonb(r)) n where n.value is distinct from to_jsonb(old) -> n.key order by n.key);
  perform public.log_admin('service_partner_edit', 'service_partners:' || p_id, jsonb_build_object('name', r.name, 'changed', changed));
end $$;
revoke execute on function public.admin_edit_service_partner(bigint, text, text, text, text, text[], text, text, text) from public, anon;
grant execute on function public.admin_edit_service_partner(bigint, text, text, text, text, text[], text, text, text) to authenticated;
