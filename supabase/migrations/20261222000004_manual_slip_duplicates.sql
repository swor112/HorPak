-- กันสลิปซ้ำตอนแอดมินตรวจเอง (SlipOK ใช้ไม่ได้ จึงไม่มีเลขอ้างอิงธุรกรรมให้เทียบ)
--   1. payments.slip_hash = ลายนิ้วมือไฟล์ (md5 ที่ Storage คำนวณ) → ไฟล์เดียวกันส่งซ้ำ หน้าแอดมินเตือน และอนุมัติซ้ำไม่ได้
--   2. แอดมินกรอกเลขอ้างอิงจากสลิปตอนอนุมัติ → ซ้ำกับใบไหนก็ตาม (รวมใบที่ SlipOK อนุมัติ) อนุมัติไม่ได้
--      และเลขที่กรอกไว้กันไม่ให้สลิปใบเดิมผ่าน SlipOK ทีหลังด้วย
alter table public.payments add column if not exists slip_hash text;
create index if not exists payments_slip_hash on public.payments (slip_hash) where slip_hash is not null;

-- ค่ามาจาก Storage เท่านั้น ผู้ส่งกำหนดเองไม่ได้ · null = ไม่มีไฟล์ที่ path นี้
create or replace function public.payment_slip_hash() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.slip_hash := (select nullif(trim(both '"' from o.metadata ->> 'eTag'), '')
    from storage.objects o where o.bucket_id = 'slips' and o.name = new.slip_path);
  return new;
end $$;
revoke execute on function public.payment_slip_hash() from public, anon, authenticated;
drop trigger if exists payments_slip_hash on public.payments;
create trigger payments_slip_hash before insert on public.payments for each row execute function public.payment_slip_hash();

update public.payments p set slip_hash = nullif(trim(both '"' from o.metadata ->> 'eTag'), '')
from storage.objects o where o.bucket_id = 'slips' and o.name = p.slip_path and p.slip_hash is null;

-- เลขอ้างอิงที่คนพิมพ์อาจต่างตัวพิมพ์เล็ก/ใหญ่จากที่ SlipOK ส่งมา: เทียบแบบไม่สนตัวพิมพ์
drop index if exists public.payments_unique_trans_ref;
create unique index payments_unique_trans_ref on public.payments (upper(slip_trans_ref)) where slip_trans_ref is not null;

-- เพิ่ม p_trans_ref (ไม่บังคับ) · ต้อง drop ตัวเดิม ไม่งั้นเรียกแบบ 3 ค่าแล้วกำกวม
drop function if exists public.admin_review_payment(bigint, boolean, text);
create function public.admin_review_payment(p_id bigint, p_approve boolean, p_reason text default null, p_trans_ref text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pay public.payments; dup bigint;
  tref text := nullif(regexp_replace(coalesce(p_trans_ref, ''), '[^A-Za-z0-9]', '', 'g'), '');
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_review_payment')); raise exception 'เฉพาะแอดมิน'; end if;
  select * into pay from public.payments where id = p_id and status = 'pending' for update;
  if not found then raise exception 'ไม่พบสลิปที่รอตรวจ'; end if;
  if p_approve then
    if length(tref) not between 6 and 100 then raise exception 'เลขอ้างอิงในสลิปไม่ถูกต้อง ตรวจตัวเลขอีกครั้ง'; end if;
    -- สลิปไฟล์เดียวกันรออยู่หลายใบ: ให้อนุมัติทีละใบ ใบหลังจะเห็นใบแรกที่อนุมัติแล้ว
    if pay.slip_hash is not null then perform pg_advisory_xact_lock(hashtext('slip:' || pay.slip_hash)); end if;
    select id into dup from public.payments where slip_hash = pay.slip_hash and id <> pay.id and status = 'approved' limit 1;
    if dup is not null then raise exception 'สลิปนี้เป็นไฟล์เดียวกับใบ #% ที่อนุมัติไปแล้ว อนุมัติซ้ำไม่ได้', dup; end if;
    select id into dup from public.payments where upper(slip_trans_ref) = upper(tref) and id <> pay.id limit 1;
    if dup is not null then raise exception 'เลขอ้างอิงนี้ใช้กับสลิป #% ไปแล้ว อนุมัติซ้ำไม่ได้', dup; end if;
  end if;
  begin
    update public.payments set status = case when p_approve then 'approved' else 'rejected' end,
      verified_by = case when p_approve then 'admin' end,
      slip_trans_ref = case when p_approve then coalesce(tref, slip_trans_ref) else slip_trans_ref end,
      reject_reason = p_reason, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  exception when unique_violation then
    raise exception 'เลขอ้างอิงนี้เพิ่งถูกใช้กับสลิปใบอื่น อนุมัติซ้ำไม่ได้';
  end;
  perform public.log_admin(case when p_approve then 'payment_approve' else 'payment_reject' end, p_id::text,
    jsonb_build_object('kind', pay.kind, 'amount', pay.amount, 'reason', p_reason, 'trans_ref', case when p_approve then tref end));
  if p_approve and pay.kind = 'booking_fee' then perform public.booking_confirm(pay.id); end if;
end $$;
revoke execute on function public.admin_review_payment(bigint, boolean, text, text) from public, anon;
grant execute on function public.admin_review_payment(bigint, boolean, text, text) to authenticated;
