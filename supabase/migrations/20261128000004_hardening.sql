-- ปิดช่องโหว่ 2 จุดที่เจอตอนต่อหน้าเว็บ
-- 1) ป้าย "ตรวจสอบที่พักแล้ว / แนบสัญญาแล้ว" (has_document) ต้องมาจากเอกสารที่แอดมินตรวจ ไม่ใช่ให้ผู้ใช้ติ๊กเอง
-- 2) หลังแอดมินตรวจ ล้าง path รูปบัตรออกจากฐานข้อมูล (หน้าแอดมินลบไฟล์ใน storage ก่อนเรียกฟังก์ชันนี้) ตาม PDPA

create or replace function public.guard_post_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.poster_name := (select verified_name from public.profiles where id = new.owner_id);
      new.resale_paid := false;
      new.status := 'active';
      new.hidden_at := null;
      new.has_document := exists (select 1 from public.verifications v
        where v.user_id = new.owner_id and v.status = 'approved' and v.doc_path is not null);
    elsif new.owner_id is distinct from old.owner_id or new.kind is distinct from old.kind
       or new.resale_paid is distinct from old.resale_paid or new.poster_name is distinct from old.poster_name
       or new.hidden_at is distinct from old.hidden_at or new.status is distinct from old.status
       or new.has_document is distinct from old.has_document then
      raise exception 'แก้ไขสถานะประกาศได้ผ่านปุ่มในหน้าจัดการประกาศเท่านั้น';
    end if;
  end if;
  return new;
end $$;

create or replace function public.admin_review_verification(p_id bigint, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.verifications;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน'; end if;
  select * into v from public.verifications where id = p_id and status = 'pending' for update;
  if not found then raise exception 'ไม่พบรายการที่รอตรวจ'; end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'กรุณาระบุเหตุผล'; end if;
  update public.verifications set status = case when p_approve then 'approved' else 'rejected' end,
    reason = p_reason, reviewed_at = now(), reviewed_by = auth.uid(), selfie_path = null where id = p_id;
  update public.profiles set
    verify_status = case when p_approve then 'approved' else 'rejected' end,
    verified_name = case when p_approve then v.full_name else verified_name end,
    verify_reason = case when p_approve then null else p_reason end
  where id = v.user_id;
  perform public.log_admin(case when p_approve then 'verify_approve' else 'verify_reject' end, v.user_id::text,
    jsonb_build_object('verification_id', p_id, 'reason', p_reason));
end $$;

revoke execute on function public.guard_post_write() from public, anon, authenticated;
revoke execute on function public.admin_review_verification(bigint, boolean, text) from public, anon;
grant execute on function public.admin_review_verification(bigint, boolean, text) to authenticated;
