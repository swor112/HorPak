-- =====================================================================
-- เก็บหลักฐานยืนยันตัวตนของผู้ที่ "ผ่าน" ไว้จนกว่าแอดมินจะลบ (กันการโกง / ใช้เป็นหลักฐานทางกฎหมาย)
-- ผู้ที่ "ไม่ผ่าน": รูปคู่บัตรลบทันที เอกสารแนบลบใน 30 วัน เหมือนเดิม
-- =====================================================================

-- ตรวจตัวตน: ผ่าน = เก็บรูปคู่บัตรไว้ · ไม่ผ่าน = ล้าง path (หน้าเว็บลบไฟล์ทันที ระบบเก็บกวาดซ้ำภายใน 1 วัน)
create or replace function public.admin_review_verification(p_id bigint, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.verifications;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน'; end if;
  select * into v from public.verifications where id = p_id and status = 'pending' for update;
  if not found then raise exception 'ไม่พบรายการที่รอตรวจ'; end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'กรุณาระบุเหตุผล'; end if;
  update public.verifications set status = case when p_approve then 'approved' else 'rejected' end,
    reason = p_reason, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  update public.profiles set
    verify_status = case when p_approve then 'approved' else 'rejected' end,
    verified_name = case when p_approve then v.full_name else verified_name end,
    verify_reason = case when p_approve then null else p_reason end
  where id = v.user_id;
  perform public.log_admin(case when p_approve then 'verify_approve' else 'verify_reject' end, v.user_id::text,
    jsonb_build_object('verification_id', p_id, 'reason', p_reason));
end $$;

-- ไฟล์ที่ครบกำหนดลบ: ไม่แตะไฟล์ยืนยันตัวตนที่ "ผ่าน" แล้ว
create or replace function public.pdpa_due_files()
returns table (bucket text, path text, ref_kind text, ref_id bigint)
language sql stable security definer set search_path = '' as $$
  select 'id-verification', v.selfie_path, 'selfie', v.id from public.verifications v
    where v.selfie_path is not null and v.status = 'rejected' and v.reviewed_at < now() - interval '1 day'
  union all
  select 'id-verification', v.doc_path, 'doc', v.id from public.verifications v
    where v.doc_path is not null and v.status = 'rejected' and v.reviewed_at < now() - interval '30 days'
  union all
  select 'slips', p.slip_path, 'slip', p.id from public.payments p
    where p.slip_purged_at is null and p.status <> 'pending' and p.reviewed_at < now() - interval '180 days'
      and not exists (select 1 from public.disputes d where d.payment_id = p.id and d.status in ('open', 'investigating'));
$$;

-- แอดมินลบไฟล์ยืนยันตัวตนเอง (หน้าเว็บลบไฟล์ใน storage ก่อน แล้วเรียกฟังก์ชันนี้ล้าง path + บันทึก)
create or replace function public.admin_clear_verification_file(p_id bigint, p_which text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.verifications;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_which not in ('selfie', 'doc') then raise exception 'ระบุไฟล์ไม่ถูกต้อง'; end if;
  select * into v from public.verifications where id = p_id for update;
  if not found then raise exception 'ไม่พบรายการนี้'; end if;
  if v.status = 'pending' then raise exception 'รายการนี้ยังรอตรวจ ตรวจให้เสร็จก่อน'; end if;
  if p_which = 'selfie' then update public.verifications set selfie_path = null where id = p_id;
  else update public.verifications set doc_path = null where id = p_id; end if;
  perform public.log_admin('verify_file_delete', v.user_id::text, jsonb_build_object('verification_id', p_id, 'file', p_which));
end $$;
revoke execute on function public.admin_clear_verification_file(bigint, text) from public, anon;
grant execute on function public.admin_clear_verification_file(bigint, text) to authenticated;
