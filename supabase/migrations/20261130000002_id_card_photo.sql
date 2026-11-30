-- =====================================================================
-- ยืนยันตัวตน: แยก "รูปหน้าบัตรประชาชน" (ชัด ๆ ใช้อ่านชื่อ/วันหมดอายุ) ออกจาก "รูปถ่ายคู่บัตร" (ใช้เทียบหน้า + รหัส)
-- เก็บถาวรเหมือนไฟล์ยืนยันตัวตนอื่น จนกว่าแอดมินจะลบ
-- =====================================================================
alter table public.verifications add column if not exists card_path text;
alter table public.verifications add constraint verifications_card_path_len check (coalesce(length(card_path), 0) <= 300);

-- ไฟล์ยืนยันตัวตนเก็บถาวรแล้ว และส่งครั้งละ 3 ไฟล์ จึงขยายโควตาต่อคนจาก 10 เป็น 30 ไฟล์
create or replace function public.storage_quota_ok(p_bucket text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects
          where bucket_id = p_bucket and (storage.foldername(name))[1] = (select auth.uid())::text)
    < case p_bucket when 'room-photos' then 300 when 'id-verification' then 30 when 'slips' then 100 else 0 end;
$$;

-- รุ่นใหม่: ต้องแนบรูปหน้าบัตร (p_card_path) · รุ่นเดิม 7 ช่องยังอยู่ให้หน้าเว็บเก่าใช้ได้ระหว่างเปลี่ยน
create or replace function public.submit_verification(
  p_kind text, p_full_name text, p_phone text, p_line text, p_code text, p_selfie_path text, p_card_path text, p_doc_path text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); vid bigint; st text; srv_code text; n int;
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
  if p_selfie_path is null or split_part(p_selfie_path, '/', 1) <> uid::text or p_selfie_path ~ '\.\.'
     or p_card_path is null or split_part(p_card_path, '/', 1) <> uid::text or p_card_path ~ '\.\.'
     or (p_doc_path is not null and (split_part(p_doc_path, '/', 1) <> uid::text or p_doc_path ~ '\.\.')) then
    raise exception 'ไฟล์ไม่ถูกต้อง';
  end if;
  if p_kind not in ('rent', 'resale') then raise exception 'ประเภทไม่ถูกต้อง'; end if;
  if p_kind = 'resale' and p_doc_path is null then raise exception 'กรุณาแนบสัญญาเช่า'; end if;
  insert into public.verifications (user_id, kind, full_name, phone, line_id, code, selfie_path, card_path, doc_path)
  values (uid, p_kind, trim(p_full_name), trim(p_phone), trim(p_line), srv_code, p_selfie_path, p_card_path, p_doc_path)
  returning id into vid;
  update public.profiles set verify_status = 'pending', phone = trim(p_phone), line_id = trim(p_line),
    verify_code = null, verify_code_at = null where id = uid;
  return vid;
end $$;
revoke execute on function public.submit_verification(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_verification(text, text, text, text, text, text, text, text) to authenticated;

-- แอดมินลบไฟล์ยืนยันตัวตนทีละไฟล์: เพิ่มรูปหน้าบัตร
create or replace function public.admin_clear_verification_file(p_id bigint, p_which text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.verifications;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_which not in ('selfie', 'card', 'doc') then raise exception 'ระบุไฟล์ไม่ถูกต้อง'; end if;
  select * into v from public.verifications where id = p_id for update;
  if not found then raise exception 'ไม่พบรายการนี้'; end if;
  if v.status = 'pending' then raise exception 'รายการนี้ยังรอตรวจ ตรวจให้เสร็จก่อน'; end if;
  if p_which = 'selfie' then update public.verifications set selfie_path = null where id = p_id;
  elsif p_which = 'card' then update public.verifications set card_path = null where id = p_id;
  else update public.verifications set doc_path = null where id = p_id; end if;
  perform public.log_admin('verify_file_delete', v.user_id::text, jsonb_build_object('verification_id', p_id, 'file', p_which));
end $$;
