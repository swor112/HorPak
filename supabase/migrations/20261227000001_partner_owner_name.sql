-- =====================================================================
-- แสดงชื่อ-นามสกุลตามบัตรของพาร์ทเนอร์บนการ์ดหน้า /services
--   * แสดงเฉพาะพาร์ทเนอร์ที่ยินยอมให้แสดงชื่อ (name_consent_at) · ใบสมัครก่อนไฟล์นี้ยินยอมแค่ชื่อร้าน เบอร์ LINE และรูป จึงไม่แสดงชื่อ
--   * ชื่ออ่านสดจาก profiles.verified_name (ทีมงานตรวจจากบัตร) ไม่คัดลอกมาเก็บซ้ำ
--   ลำดับ deploy: ใช้ไฟล์นี้กับฐานข้อมูลก่อน แล้วค่อยขึ้นหน้าเว็บ (หน้าเว็บรุ่นเดิมยังสมัครได้ แต่ถือว่ายังไม่ยินยอมให้แสดงชื่อ)
-- =====================================================================
alter table public.service_partners add column if not exists name_consent_at timestamptz;

-- ชื่อเจ้าของร้านที่แสดงอยู่ · คนทั่วไปอ่าน profiles ไม่ได้ จึงเปิดผ่านฟังก์ชันนี้ที่คืนแค่ เลขร้าน + ชื่อ
create or replace function public.partner_owner_names()
returns table (id bigint, owner_name text) language sql stable security definer set search_path = '' as $$
  select s.id, p.verified_name
  from public.service_partners s join public.profiles p on p.id = s.owner_id
  where s.active and s.name_consent_at is not null and p.verify_status = 'approved' and p.banned_at is null
    and nullif(btrim(p.verified_name), '') is not null;
$$;
revoke execute on function public.partner_owner_names() from public;
grant execute on function public.partner_owner_names() to anon, authenticated;

-- ใบสมัครส่งความยินยอมให้แสดงชื่อมาด้วย (ค่าเริ่มต้น = ไม่ยินยอม)
do $do$
declare d text; n text; o text;
begin
  d := pg_get_functiondef('public.apply_service_partner(text,text,text,text,text[],text,text,boolean,text,text[])'::regprocedure);
  n := replace(d, 'p_work_photos text[] DEFAULT ''{}''::text[])', 'p_work_photos text[] DEFAULT ''{}''::text[], p_name_consent boolean DEFAULT false)');
  if n = d then raise exception 'apply_service_partner: แก้พารามิเตอร์ไม่ได้'; end if;
  o := n;
  n := replace(n, 'insert into public.service_partners (shop_photo,', 'insert into public.service_partners (name_consent_at, shop_photo,');
  if n = o then raise exception 'apply_service_partner: ไม่พบบรรทัด insert'; end if;
  o := n;
  n := replace(n, 'values (p_shop_photo,', 'values (case when p_name_consent then now() end, p_shop_photo,');
  if n = o then raise exception 'apply_service_partner: ไม่พบบรรทัด values'; end if;
  drop function public.apply_service_partner(text, text, text, text, text[], text, text, boolean, text, text[]);
  execute n;
end $do$;
revoke execute on function public.apply_service_partner(text, text, text, text, text[], text, text, boolean, text, text[], boolean) from public, anon;
grant execute on function public.apply_service_partner(text, text, text, text, text[], text, text, boolean, text, text[], boolean) to authenticated;
