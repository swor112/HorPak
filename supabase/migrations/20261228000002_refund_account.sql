-- ขอเงินคืน: ลูกค้ากรอกบัญชีหรือพร้อมเพย์สำหรับรับเงินคืนมาพร้อมคำขอ
-- อ่านได้แค่เจ้าของเรื่องกับแอดมิน (policy เดิมของ disputes) · ลบเมื่อครบ 180 วันหลังปิดเรื่อง หรือทันทีที่บัญชีผู้ใช้ถูกลบ

alter table public.disputes
  add column if not exists refund_bank text,
  add column if not exists refund_account text,
  add column if not exists refund_name text,
  add column if not exists refund_slip text;
alter table public.disputes drop constraint if exists disputes_refund_bank_check;
alter table public.disputes add constraint disputes_refund_bank_check check (refund_bank is null or refund_bank in ('promptpay', 'kbank', 'scb', 'ktb', 'bbl', 'gsb', 'bay', 'ttb', 'baac', 'ghb', 'uob', 'cimb', 'kkp', 'tisco', 'lhb', 'ibank', 'tcrb'));
alter table public.disputes drop constraint if exists disputes_refund_account_check;
alter table public.disputes add constraint disputes_refund_account_check check (
  num_nonnulls(refund_bank, refund_account, refund_name) in (0, 3)
  and (refund_account is null or (kind = 'refund' and refund_account ~ '^[0-9]{10,15}$' and length(refund_name) between 2 and 100)));

-- เนื้อเดิมจาก 20261220000007 (รวมการเข้าคิวจาก 20261224000001) + บัญชีรับเงินคืน (เพิ่มพารามิเตอร์ จึงต้องลบตัวเก่าก่อน ไม่ให้มี 2 ตัวชื่อซ้ำ)
drop function if exists public.open_dispute(bigint, text, text, text);
create or replace function public.open_dispute(p_payment_id bigint, p_kind text, p_detail text, p_reason text default null, p_refund_to jsonb default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); pay public.payments; did bigint; reason text := nullif(trim(p_reason), ''); body text := coalesce(trim(p_detail), '');
  req_status text; hold numeric; r_bank text; r_acc text; r_name text;
begin
  perform pg_advisory_xact_lock(hashtextextended('horpak:user:' || coalesce(auth.uid()::text, ''), 0));
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อน'; end if;
  select * into pay from public.payments where id = p_payment_id and payer_id = uid;
  if not found then raise exception 'ไม่พบรายการชำระนี้ในบัญชีของคุณ'; end if;
  if pay.status <> 'approved' then raise exception 'แจ้งได้เฉพาะรายการที่ชำระสำเร็จแล้ว'; end if;
  if pay.reviewed_at < now() - interval '60 days' then raise exception 'แจ้งได้ภายใน 60 วันหลังชำระ เกินแล้วติดต่อทีมงานทางข้อความ'; end if;
  if coalesce(p_kind, '') not in ('refund', 'no_contact', 'scam', 'wrong_info', 'other') then raise exception 'เลือกหัวข้อก่อน'; end if;
  if p_kind = 'refund' then
    if reason is null then raise exception 'เลือกเหตุผลที่ขอเงินคืนก่อน'; end if;
    if reason not in ('room_taken', 'no_contact_owner', 'not_as_listed', 'price_mismatch', 'fee_not_deducted',
                      'found_other', 'plan_changed', 'wrong_room', 'pay_mistake', 'suspect_scam', 'other') then
      raise exception 'เหตุผลที่ขอเงินคืนไม่ถูกต้อง'; end if;
    if reason = 'other' and body = '' then raise exception 'เลือก "อื่นๆ" ต้องพิมพ์เหตุผลที่ขอเงินคืน'; end if;
    -- ค่าจองที่ได้ห้อง (ติดจอง / สำเร็จ): ขอคืนได้ภายในเวลาติดจองเท่านั้น
    if pay.kind = 'booking_fee' then
      select status into req_status from public.requests where id = pay.request_id;
      hold := coalesce((select reserve_hold_h from public.app_settings limit 1), 72);
      if req_status in ('open', 'done') and coalesce(pay.reviewed_at, pay.created_at) < now() - make_interval(secs => hold * 3600) then
        raise exception 'ขอคืนค่าจองได้ภายใน % ชม. หลังชำระ เลยกำหนดแล้ว ระบบถือว่าตกลงเช่า · มีปัญหาอื่น เลือกหัวข้ออื่นแจ้งทีมงานได้', trim(to_char(hold, 'FM999990.##'));
      end if;
    end if;
    -- บัญชีรับเงินคืน: หน้าเว็บบังคับกรอก · ไม่ส่งมา (หน้าเว็บรุ่นเก่าที่เปิดค้างไว้) ยังแจ้งเรื่องได้ ทีมงานถามต่อทางแชต
    if p_refund_to is not null then
      r_bank := p_refund_to ->> 'bank'; r_acc := regexp_replace(coalesce(p_refund_to ->> 'account', ''), '[[:space:]-]', '', 'g');
      r_name := trim(coalesce(p_refund_to ->> 'name', ''));
      if coalesce(r_bank, '') not in ('promptpay', 'kbank', 'scb', 'ktb', 'bbl', 'gsb', 'bay', 'ttb', 'baac', 'ghb', 'uob', 'cimb', 'kkp', 'tisco', 'lhb', 'ibank', 'tcrb') then
        raise exception 'เลือกธนาคารหรือพร้อมเพย์ที่ใช้รับเงินคืน'; end if;
      if r_acc !~ (case when r_bank = 'promptpay' then '^(0[0-9]{9}|[0-9]{13})$' else '^[0-9]{10,15}$' end) then
        raise exception 'เลขบัญชีรับเงินคืนไม่ถูกต้อง ตรวจอีกครั้ง'; end if;
      if length(r_name) not between 2 and 100 then raise exception 'ใส่ชื่อบัญชีรับเงินคืน'; end if;
    end if;
    -- เหตุผลจากรายการพอแล้ว รายละเอียดเพิ่มเติมไม่บังคับ (detail ห้ามว่าง จึงใส่ขีดไว้)
    if body = '' then body := '-'; end if;
  else
    reason := null;
    if body = '' then raise exception 'เล่ารายละเอียดให้ทีมงานฟังก่อน'; end if;
  end if;
  if exists (select 1 from public.disputes where payment_id = p_payment_id and status in ('open', 'investigating')) then
    raise exception 'รายการนี้มีเรื่องที่ทีมงานกำลังดูอยู่แล้ว'; end if;
  if (select count(*) from public.disputes where opened_by = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'วันนี้แจ้งเรื่องครบ 5 ครั้งแล้ว'; end if;
  insert into public.disputes (payment_id, opened_by, kind, detail, refund_reason, refund_bank, refund_account, refund_name)
  values (p_payment_id, uid, p_kind, left(body, 2000), reason, r_bank, r_acc, r_name)
  returning id into did;
  return did;
end $$;
revoke execute on function public.open_dispute(bigint, text, text, text, jsonb) from public, anon;
grant execute on function public.open_dispute(bigint, text, text, text, jsonb) to authenticated;

-- ลบบัญชีผู้ใช้ → เรื่องยังอยู่เป็นหลักฐานทางบัญชี แต่เลขบัญชีและชื่อถูกลบ
create or replace function public.clear_refund_account()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.opened_by is null then new.refund_bank := null; new.refund_account := null; new.refund_name := null; new.refund_slip := null; end if;
  return new;
end $$;
revoke execute on function public.clear_refund_account() from public, anon, authenticated;
drop trigger if exists disputes_clear_account on public.disputes;
create trigger disputes_clear_account before update of opened_by on public.disputes for each row execute function public.clear_refund_account();

-- เนื้อเดิมจาก 20261228000001 + ลบบัญชีรับเงินคืนของเรื่องที่ปิดเกิน 180 วัน
create or replace function public.pdpa_mark_purged(p_items jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare it jsonb; nc int := 0; ns int := 0; nd int := 0; np int := 0; no int := 0; nm int := 0; nh int := 0; na int := 0;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if it ->> 'ref_kind' = 'card' then update public.verifications set card_path = null where id = (it ->> 'ref_id')::bigint; nc := nc + 1;
    elsif it ->> 'ref_kind' = 'selfie' then update public.verifications set selfie_path = null where id = (it ->> 'ref_id')::bigint; ns := ns + 1;
    elsif it ->> 'ref_kind' = 'doc' then update public.verifications set doc_path = null where id = (it ->> 'ref_id')::bigint; nd := nd + 1;
    elsif it ->> 'ref_kind' = 'slip' then update public.payments set slip_purged_at = now(), slip_check = null where id = (it ->> 'ref_id')::bigint; np := np + 1;
    elsif it ->> 'ref_kind' = 'chat' then
      -- สลิปโอนคืนเป็นไฟล์เดียวกับที่ส่งในแชต ลบพร้อมกัน
      update public.disputes d set refund_slip = null from public.support_messages m where m.id = (it ->> 'ref_id')::bigint and d.refund_slip = m.file_path;
      update public.support_messages set file_path = null, file_purged_at = now() where id = (it ->> 'ref_id')::bigint; nh := nh + 1;
    elsif it ->> 'ref_kind' = 'orphan' then no := no + 1;
    end if;
  end loop;
  update public.slip_checks set message = null where message is not null and created_at < now() - interval '90 days';
  get diagnostics nm = row_count;
  update public.disputes set refund_bank = null, refund_account = null, refund_name = null
    where refund_account is not null and resolved_at < now() - interval '180 days';
  get diagnostics na = row_count;
  insert into public.admin_log (actor_id, action, target, detail)
  values (null, 'pdpa_purge', 'storage', jsonb_build_object('cards', nc, 'selfies', ns, 'docs', nd, 'slips', np, 'orphans', no, 'chat_files', nh, 'refund_accounts', na, 'slip_check_messages', nm));
end $$;
revoke execute on function public.pdpa_mark_purged(jsonb) from public, anon, authenticated;
grant execute on function public.pdpa_mark_purged(jsonb) to service_role;

-- คืนเงิน: ทีมงานแนบสลิปโอนคืนแทนการพิมพ์เลขอ้างอิง ลูกค้าได้สลิปในแชตทันที · เลขอ้างอิงยังใช้ได้ (กรณีบัญชีผู้แจ้งถูกลบแล้ว)
create index if not exists disputes_refund_slip_idx on public.disputes (refund_slip) where refund_slip is not null;
drop function if exists public.admin_update_dispute(bigint, text, text, int, text);
create or replace function public.admin_update_dispute(p_id bigint, p_status text, p_note text, p_refund_amount int default null, p_refund_ref text default null, p_refund_slip text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.disputes; pay public.payments; msg text; ref text := nullif(left(trim(p_refund_ref), 100), ''); slip text;
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_update_dispute')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select * into d from public.disputes where id = p_id for update;
  if not found then raise exception 'ไม่พบเรื่องนี้'; end if;
  if d.status in ('refunded', 'closed') then raise exception 'เรื่องนี้ปิดไปแล้ว'; end if;
  if p_status not in ('investigating', 'refunded', 'closed') then raise exception 'สถานะไม่ถูกต้อง'; end if;
  if p_status = 'closed' and coalesce(trim(p_note), '') = '' then raise exception 'ใส่เหตุผลที่ปิดเรื่อง (ผู้ใช้จะเห็น)'; end if;
  if p_status = 'refunded' then
    select * into pay from public.payments where id = d.payment_id for update;
    if not found then raise exception 'ไม่พบรายการชำระของเรื่องนี้'; end if;
    if coalesce(p_refund_amount, 0) <= 0 then raise exception 'ใส่ยอดที่คืน'; end if;
    if pay.refunded_amount + p_refund_amount > pay.amount then
      raise exception 'ยอดคืนรวมเกินยอดที่จ่าย (จ่าย % บาท คืนไปแล้ว % บาท)', pay.amount, pay.refunded_amount; end if;
    slip := nullif(p_refund_slip, '');
    if ref is null and slip is null then raise exception 'แนบสลิปที่โอนคืนลูกค้า'; end if;
    if slip is not null and (d.opened_by is null or split_part(slip, '/', 1) <> d.opened_by::text or split_part(slip, '/', 2) !~ '^staff-') then
      raise exception 'สลิปโอนคืนไม่ถูกต้อง แนบใหม่อีกครั้ง'; end if;
    update public.payments set refunded_amount = refunded_amount + p_refund_amount, refunded_at = now() where id = pay.id;
  end if;
  update public.disputes set status = p_status, admin_note = nullif(left(trim(p_note), 1000), ''),
    refund_amount = case when p_status = 'refunded' then p_refund_amount else refund_amount end,
    refund_ref = case when p_status = 'refunded' then ref else refund_ref end,
    refund_slip = case when p_status = 'refunded' then slip else refund_slip end,
    resolved_by = case when p_status in ('refunded', 'closed') then auth.uid() end,
    resolved_at = case when p_status in ('refunded', 'closed') then now() end
  where id = p_id;
  msg := case p_status
    when 'investigating' then 'ทีมงานรับเรื่องที่คุณแจ้ง (เรื่องที่ ' || p_id || ') แล้ว กำลังตรวจสอบ'
    when 'refunded' then 'ทีมงานโอนเงินคืนให้แล้ว ' || p_refund_amount || ' บาท (เรื่องที่ ' || p_id || coalesce(', เลขอ้างอิง ' || ref, '') || ')' || case when slip is not null then ' ดูสลิปที่แนบมาได้เลย' else '' end
    else 'ทีมงานปิดเรื่องที่ ' || p_id || ' แล้ว'
  end || coalesce(E'\n' || nullif(trim(p_note), ''), '');
  if d.opened_by is not null then
    -- guard_support_file ตรวจว่าอัปโหลดสลิปแล้วจริง
    insert into public.support_messages (user_id, from_admin, admin_id, body, read_by_admin, file_path) values (d.opened_by, true, auth.uid(), left(msg, 2000), true, slip);
  end if;
  perform public.log_admin('dispute_' || p_status, p_id::text,
    jsonb_build_object('payment_id', d.payment_id, 'note', p_note, 'refund_amount', p_refund_amount, 'refund_ref', ref, 'refund_slip', slip));
end $$;
revoke execute on function public.admin_update_dispute(bigint, text, text, int, text, text) from public, anon;
grant execute on function public.admin_update_dispute(bigint, text, text, int, text, text) to authenticated;
