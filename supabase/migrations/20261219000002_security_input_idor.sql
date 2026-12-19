-- =====================================================================
-- ตรวจความปลอดภัย 2026-12-19 (ส่วนที่ 2/3): IDOR · ตรวจค่าที่รับเข้า · จำกัดจำนวน · ค่าที่ผู้ใช้ปลอมได้
--
-- IDOR (ข้อมูลที่ไม่ใช่ของผู้เรียกต้องตอบเหมือนไม่พบ)
--   * get_request_contact: เดิมคนนอกได้ "ไม่มีสิทธิ์" เฉพาะคำขอที่ชำระแล้ว → ไล่ id รู้ได้ว่าคำขอไหนชำระแล้ว
--     ตอนนี้ตอบ "ยังไม่สามารถดูข้อมูลติดต่อได้" เหมือนกันทุกกรณี
--   * report_post: ประกาศที่ซ่อน/ปิดอยู่ (คนทั่วไปมองไม่เห็น) ตอบ "ไม่พบประกาศนี้" เหมือนไม่มี
-- ค่าว่าง (null) หลุดผ่าน `x not in (...)` (null not in → null → ไม่ raise)
--   * admin_clear_verification_file(p_which null) เดิมลบไฟล์สัญญา (doc) ทิ้ง
--   * admin_resolve_reports(p_action null) เดิมปิดรายงานทั้งหมดเป็น dismissed
--   * open_dispute / set_room_status / submit_verification ล้มด้วยข้อความอังกฤษของ constraint
-- เบอร์: create_request ตรวจรูปแบบเบอร์ก่อนบันทึก (เดิม "abc"/เลขไทยทำให้ profiles.phone กลายเป็น NULL)
-- ความยาว/รูปแบบ: submit_verification ตรวจชื่อ/เบอร์/LINE/ชื่อไฟล์เป็นภาษาไทยก่อนชน constraint
--   cancel_request ตัดเหตุผลไม่เกิน 100 ตัวอักษร (เดิมชน constraint)
-- ค่าที่ผู้ใช้ปลอมได้ผ่าน API ตรง
--   * support_messages.created_at: ใส่วันที่ย้อนหลังแล้วข้ามเพดาน 30 ข้อความ/วันได้ → บังคับ now()
--   * posts.created_at: ใส่วันที่อนาคตแล้วประกาศค้างบนสุดของหน้าแรก (เรียงตาม created_at) → บังคับ now() / ห้ามแก้
--   * rooms.reserved_at: เจ้าของตั้งย้อนหลังได้ → ระบบเปลี่ยนห้องเป็น "เต็ม" ทันที ตัดเวลาติดจอง 48 ชม. ของผู้จอง
--     → ห้ามแก้ตรง (เปลี่ยนได้ผ่าน set_room_status / ระบบเท่านั้น) · rooms.created_at ห้ามแก้
-- จำกัดจำนวน (กันสแปมผ่าน API ตรง · ค่าเผื่อไว้สูงกว่าการใช้งานปกติมาก)
--   * ลงประกาศได้ไม่เกิน 20 ประกาศ/24 ชม. · ห้องไม่เกิน 300 ห้อง/ประกาศ · รูปไม่เกิน 20 รูป/ประกาศ (หน้าเว็บให้ 8)
--   แอดมิน (aal2) ไม่ถูกจำกัด
-- log: admin_reply_support บันทึก admin_log (ไม่เก็บเนื้อความ เก็บแค่ความยาว)
-- ข้อความ error: test_skip_payment ไม่ใส่สถานะภายในลงข้อความที่ผู้ใช้เห็น (บันทึกใน server log แทน)
-- notifications.link: admin_send_notification แจ้งภาษาไทยถ้าลิงก์มีอักขระควบคุม/backslash (constraint ใน 20261219000001)
-- =====================================================================

-- ---------------------------------------------------------------------
-- IDOR: get_request_contact
-- ---------------------------------------------------------------------
create or replace function public.get_request_contact(p_id bigint)
returns table (name text, phone text, line_id text, discount_code text)
language plpgsql stable security definer set search_path = '' as $$
declare req public.requests; p public.posts; uid uuid := auth.uid();
begin
  select * into req from public.requests where id = p_id;
  if found then
    select po.* into p from public.rooms ro join public.posts po on po.id = ro.post_id where ro.id = req.room_id;
  end if;
  -- ไม่ใช่คู่สัญญา / ไม่มีคำขอนี้ / ยังไม่ชำระ → ข้อความเดียวกัน (ไม่บอกว่ามีอยู่หรือชำระแล้ว)
  if req.id is null or uid is null
     or not (uid = req.student_id or uid = p.owner_id or public.is_admin())
     or req.discount_code is null or req.status not in ('open', 'expired') then
    raise exception 'ยังไม่สามารถดูข้อมูลติดต่อได้';
  end if;
  if uid = req.student_id then
    return query select p.poster_name, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = p.owner_id;
  else
    return query select req.nickname, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = req.student_id;
  end if;
end $$;
revoke execute on function public.get_request_contact(bigint) from public, anon;
grant execute on function public.get_request_contact(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- IDOR: report_post รายงานได้เฉพาะประกาศที่คนทั่วไปมองเห็น
-- ---------------------------------------------------------------------
create or replace function public.report_post(p_post_id bigint, p_reason text, p_detail text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.posts;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อนรายงาน'; end if;
  select * into p from public.posts where id = p_post_id;
  if not found or p.status <> 'active' or p.admin_hidden then raise exception 'ไม่พบประกาศนี้'; end if;
  if p.owner_id = uid then raise exception 'รายงานประกาศของตัวเองไม่ได้'; end if;
  if p_reason is null or p_reason not in ('fake', 'scam', 'wrong_info', 'contact_in_post', 'unavailable', 'spam', 'other') then raise exception 'เลือกเหตุผลก่อน'; end if;
  if p_reason = 'other' and coalesce(trim(p_detail), '') = '' then raise exception 'เลือก "อื่นๆ" ต้องเขียนรายละเอียดด้วย'; end if;
  if (select count(*) from public.post_reports where reporter_id = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'วันนี้รายงานครบ 10 ครั้งแล้ว ลองใหม่พรุ่งนี้'; end if;
  if exists (select 1 from public.post_reports where post_id = p_post_id and reporter_id = uid and status = 'open') then
    raise exception 'คุณรายงานประกาศนี้ไว้แล้ว ทีมงานกำลังตรวจ'; end if;
  insert into public.post_reports (post_id, reporter_id, reason, detail) values (p_post_id, uid, p_reason, nullif(left(trim(p_detail), 1000), ''));
end $$;
revoke execute on function public.report_post(bigint, text, text) from public, anon;
grant execute on function public.report_post(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- submit_verification (8 อาร์กิวเมนต์ ตัวเดียวที่เหลือ): ตรวจค่าก่อนชน constraint ภาษาอังกฤษ
-- เบอร์ใช้กฎเดียวกับ check_profile_fields (ตัวเลข 9–10 หลักขึ้นต้น 0 หลังตัดขีด/เว้นวรรค) ค่าที่เคยผ่านยังผ่าน
-- ชื่อไฟล์ใช้กฎเดียวกับ storage policy "storage: upload own folder" (ไฟล์ที่อัปโหลดได้จริงผ่านเสมอ)
-- ---------------------------------------------------------------------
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
  if coalesce(p_kind, '') not in ('rent', 'resale') then raise exception 'ประเภทไม่ถูกต้อง'; end if;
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

-- ---------------------------------------------------------------------
-- open_dispute: หัวข้อว่างได้ข้อความไทย
-- ---------------------------------------------------------------------
create or replace function public.open_dispute(p_payment_id bigint, p_kind text, p_detail text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); pay public.payments; did bigint;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อน'; end if;
  select * into pay from public.payments where id = p_payment_id and payer_id = uid;
  if not found then raise exception 'ไม่พบรายการชำระนี้ในบัญชีของคุณ'; end if;
  if pay.status <> 'approved' then raise exception 'แจ้งได้เฉพาะรายการที่ชำระสำเร็จแล้ว'; end if;
  if pay.reviewed_at < now() - interval '60 days' then raise exception 'แจ้งได้ภายใน 60 วันหลังชำระ เกินแล้วติดต่อทีมงานทางข้อความ'; end if;
  if coalesce(p_kind, '') not in ('refund', 'no_contact', 'scam', 'wrong_info', 'other') then raise exception 'เลือกหัวข้อก่อน'; end if;
  if coalesce(trim(p_detail), '') = '' then raise exception 'เล่ารายละเอียดให้ทีมงานฟังก่อน'; end if;
  if exists (select 1 from public.disputes where payment_id = p_payment_id and status in ('open', 'investigating')) then
    raise exception 'รายการนี้มีเรื่องที่ทีมงานกำลังดูอยู่แล้ว'; end if;
  if (select count(*) from public.disputes where opened_by = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'วันนี้แจ้งเรื่องครบ 5 ครั้งแล้ว'; end if;
  insert into public.disputes (payment_id, opened_by, kind, detail) values (p_payment_id, uid, p_kind, left(trim(p_detail), 2000))
  returning id into did;
  return did;
end $$;
revoke execute on function public.open_dispute(bigint, text, text) from public, anon;
grant execute on function public.open_dispute(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- set_room_status: สถานะว่างได้ข้อความไทย (เนื้อเดิมจาก 20261201000002)
-- ---------------------------------------------------------------------
create or replace function public.set_room_status(p_room_id bigint, p_status text, p_refund boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare ro public.rooms;
begin
  if coalesce(p_status, '') not in ('available', 'reserved', 'rented') then raise exception 'สถานะห้องไม่ถูกต้อง'; end if;
  select r.* into ro from public.rooms r join public.posts po on po.id = r.post_id
  where r.id = p_room_id and (po.owner_id = auth.uid() or public.is_admin()) for update of r;
  if not found then raise exception 'ไม่พบห้องของคุณ'; end if;

  if p_status = 'available' or (p_status = 'rented' and coalesce(p_refund, false)) then
    perform public.cancel_paid_booking(p_room_id,
      case when p_status = 'rented' then 'เจ้าของหอแจ้งว่าห้อง ' || ro.room_no || ' ที่คุณจองเต็มแล้ว'
           else 'เจ้าของหอยกเลิกการจองห้อง ' || ro.room_no end);
  end if;
  -- คนที่กำลังชำระค่าจองอยู่: ห้องไม่ว่างแล้ว ปลดล็อก (ถ้าโอนมาทีหลัง ระบบคืนเงินให้เอง)
  if p_status <> 'available' then
    update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now()
    where room_id = p_room_id and status in ('wait', 'stpay');
  end if;
  update public.rooms set status = p_status,
    reserved_at = case when p_status = 'reserved' then case when ro.status = 'reserved' then ro.reserved_at else now() end end
  where id = p_room_id;
end $$;
revoke execute on function public.set_room_status(bigint, text, boolean) from public, anon;
grant execute on function public.set_room_status(bigint, text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- cancel_request: เหตุผลยาวเกินตัดเหลือ 100 ตัวอักษร (หน้าเว็บส่งจากตัวเลือกสั้นๆ อยู่แล้ว)
-- ---------------------------------------------------------------------
create or replace function public.cancel_request(p_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.requests set status = 'cancelled', cancel_reason = nullif(left(trim(p_reason), 100), ''), updated_at = now()
  where id = p_id and student_id = auth.uid() and status in ('wait', 'stpay');
  if not found then raise exception 'ยกเลิกคำขอนี้ไม่ได้'; end if;
end $$;
revoke execute on function public.cancel_request(bigint, text) from public, anon;
grant execute on function public.cancel_request(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- แอดมิน: ค่าว่างต้องไม่กลายเป็นคำสั่งลบ/ปิด
-- ---------------------------------------------------------------------
create or replace function public.admin_clear_verification_file(p_id bigint, p_which text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.verifications;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if coalesce(p_which, '') not in ('selfie', 'card', 'doc') then raise exception 'ระบุไฟล์ไม่ถูกต้อง'; end if;
  select * into v from public.verifications where id = p_id for update;
  if not found then raise exception 'ไม่พบรายการนี้'; end if;
  if v.status = 'pending' then raise exception 'รายการนี้ยังรอตรวจ ตรวจให้เสร็จก่อน'; end if;
  if p_which = 'selfie' then update public.verifications set selfie_path = null where id = p_id;
  elsif p_which = 'card' then update public.verifications set card_path = null where id = p_id;
  else update public.verifications set doc_path = null where id = p_id; end if;
  perform public.log_admin('verify_file_delete', v.user_id::text, jsonb_build_object('verification_id', p_id, 'file', p_which));
end $$;
revoke execute on function public.admin_clear_verification_file(bigint, text) from public, anon;
grant execute on function public.admin_clear_verification_file(bigint, text) to authenticated;

create or replace function public.admin_resolve_reports(p_post_id bigint, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if coalesce(p_action, '') not in ('hide', 'dismiss') then raise exception 'คำสั่งไม่ถูกต้อง'; end if;
  if p_action = 'hide' then
    if coalesce(trim(p_note), '') = '' then raise exception 'ใส่เหตุผลที่ซ่อน (เจ้าของประกาศจะเห็น)'; end if;
    perform public.admin_hide_post(p_post_id, trim(p_note));
  end if;
  update public.post_reports set status = case when p_action = 'hide' then 'actioned' else 'dismissed' end,
    admin_note = nullif(left(trim(p_note), 500), ''), reviewed_by = auth.uid(), reviewed_at = now()
  where post_id = p_post_id and status = 'open';
  get diagnostics n = row_count;
  perform public.log_admin(case when p_action = 'hide' then 'report_actioned' else 'report_dismissed' end, p_post_id::text,
    jsonb_build_object('reports', n, 'note', p_note));
end $$;
revoke execute on function public.admin_resolve_reports(bigint, text, text) from public, anon;
grant execute on function public.admin_resolve_reports(bigint, text, text) to authenticated;

-- ตอบข้อความช่วยเหลือ: เดิมไม่มี log · เก็บแค่ผู้รับและความยาว (เนื้อความอยู่ใน support_messages แล้ว)
create or replace function public.admin_reply_support(p_user uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'กรุณาพิมพ์ข้อความ'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'ไม่พบผู้ใช้'; end if;
  insert into public.support_messages (user_id, from_admin, admin_id, body, read_by_admin)
  values (p_user, true, auth.uid(), left(trim(p_body), 2000), true);
  update public.support_messages set read_by_admin = true where user_id = p_user and not from_admin;
  perform public.log_admin('support_reply', p_user::text, jsonb_build_object('length', length(left(trim(p_body), 2000))));
end $$;
revoke execute on function public.admin_reply_support(uuid, text) from public, anon;
grant execute on function public.admin_reply_support(uuid, text) to authenticated;

-- ส่งแจ้งเตือน: ลิงก์ห้ามมีอักขระควบคุม/backslash (ตรงกับ notifications_link_safe) · ค่าว่างได้ข้อความไทย
create or replace function public.admin_send_notification(p_kind text, p_title text, p_body text, p_link text, p_audience text, p_user uuid default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare nid bigint;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if coalesce(p_kind, '') not in ('admin', 'news', 'update') then raise exception 'เลือกประเภทแจ้งเตือน'; end if;
  if coalesce(p_audience, '') not in ('all', 'seeker', 'seller', 'user') then raise exception 'เลือกผู้รับ'; end if;
  if p_audience = 'user' and p_user is null then raise exception 'ไม่พบผู้รับ'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'ใส่หัวข้อ'; end if;
  if nullif(trim(p_link), '') is not null and (trim(p_link) !~ '^/[^/\\]' or trim(p_link) ~ '[[:cntrl:]\\]' or length(trim(p_link)) > 300) then
    raise exception 'ลิงก์ต้องเป็นหน้าในเว็บ เช่น /?kind=rent'; end if;
  insert into public.notifications (user_id, audience, kind, title, body, link, created_by)
  values (case when p_audience = 'user' then p_user end, p_audience, p_kind, left(trim(p_title), 120),
          nullif(left(trim(p_body), 1000), ''), nullif(trim(p_link), ''), auth.uid())
  returning id into nid;
  perform public.log_admin('notify_send', nid::text, jsonb_build_object('audience', p_audience, 'user', p_user, 'kind', p_kind, 'title', p_title));
  return nid;
end $$;
revoke execute on function public.admin_send_notification(text, text, text, text, text, uuid) from public, anon;
grant execute on function public.admin_send_notification(text, text, text, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- test_skip_payment: ข้อความที่ผู้ใช้เห็นไม่บอกสถานะภายใน (เนื้อเดิมจาก 20261218000004)
-- สถานะจริงเขียนลง server log (Supabase → Logs → Postgres ค้นคำ test_skip_payment)
-- ---------------------------------------------------------------------
create or replace function public.test_skip_payment(p_request_id bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); req public.requests; ro public.rooms; po public.posts; pay public.payments; res text;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if not public.is_payment_tester() then raise exception 'บัญชีนี้ใช้ปุ่มทดสอบไม่ได้'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  -- ล็อกคำขอก่อนห้อง (ลำดับเดียวกับ booking_confirm กัน deadlock)
  select * into req from public.requests where id = p_request_id and student_id = uid for update;
  if not found then raise exception 'ไม่พบการจองนี้'; end if;
  if req.status <> 'stpay' or req.student_deadline <= now() then
    raise exception 'การจองนี้หมดเวลาชำระหรือไม่อยู่ในขั้นชำระแล้ว';
  end if;
  if coalesce(req.student_fee, 0) < 1 then raise exception 'ยอดค่าจองไม่ถูกต้อง กรุณาติดต่อทีมงาน'; end if;
  if exists (select 1 from public.payments where request_id = req.id and status = 'pending') then
    raise exception 'ส่งสลิปแล้ว รอทีมงานตรวจ';
  end if;
  -- ห้องต้องยังจองได้ ไม่งั้น booking_confirm จะเปิดเรื่องคืนเงินจริงให้ยอดทดสอบ
  select * into ro from public.rooms where id = req.room_id for update;
  select * into po from public.posts where id = ro.post_id;
  if ro.status <> 'available' or po.status <> 'active' or po.admin_hidden
     or exists (select 1 from public.requests where room_id = req.room_id and id <> req.id and status in ('wait', 'stpay', 'open')) then
    raise exception 'ห้องนี้ไม่ว่างแล้ว';
  end if;
  -- ข้ามได้เฉพาะประกาศของบัญชีทดสอบ หรือบัญชีแอดมิน (เหตุผลเดิมดู 20261218000004)
  if not exists (select 1 from public.payment_testers where user_id = po.owner_id)
     and not exists (select 1 from public.profiles where id = po.owner_id and role = 'admin') then
    raise exception 'ปุ่มทดสอบใช้ได้เฉพาะประกาศของบัญชีทดสอบ';
  end if;

  insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path, status, is_test, reviewed_at, slip_purged_at)
  values (uid, 'booking_fee', req.student_fee, req.id, 'TEST-SKIP', 'test-skip/' || req.id, 'approved', true, now(), now())
  returning * into pay;
  res := public.booking_confirm(pay.id);
  if res is distinct from 'open' then
    raise log 'test_skip_payment request=% booking_confirm=%', req.id, res;
    raise exception 'ยืนยันการจองแบบทดสอบไม่สำเร็จ ลองใหม่หรือติดต่อทีมงาน';
  end if;
  perform public.log_admin('test_skip_payment', req.id::text,
    jsonb_build_object('payment_id', pay.id, 'amount', pay.amount, 'room_id', req.room_id));
  return res;
end $$;
revoke execute on function public.test_skip_payment(bigint) from public, anon;
grant execute on function public.test_skip_payment(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- support_messages: เวลาส่งมาจากเซิร์ฟเวอร์เสมอ (เพดาน 30 ข้อความ/วันนับจาก created_at)
-- ---------------------------------------------------------------------
create or replace function public.guard_support_rate()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  if not new.from_admin and (select count(*) from public.support_messages
      where user_id = new.user_id and not from_admin and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'ส่งข้อความได้สูงสุด 30 ข้อความต่อวัน';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- posts: created_at จากเซิร์ฟเวอร์ · ห้ามแก้ภายหลัง · ไม่เกิน 20 ประกาศ/24 ชม. (เนื้อเดิมจาก 20261129000004)
-- ---------------------------------------------------------------------
create or replace function public.guard_post_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.created_at := now();
      if (select count(*) from public.posts where owner_id = new.owner_id and created_at > now() - interval '24 hours') >= 20 then
        raise exception 'ลงประกาศได้สูงสุด 20 ประกาศต่อวัน ลองใหม่พรุ่งนี้';
      end if;
      new.poster_name := (select verified_name from public.profiles where id = new.owner_id);
      new.resale_paid := false;
      new.status := 'active';
      new.hidden_at := null;
      new.admin_hidden := false;
      new.admin_reason := null;
      new.admin_hidden_by_ban := false;
      new.has_document := exists (select 1 from public.verifications v
        where v.user_id = new.owner_id and v.status = 'approved' and v.doc_path is not null);
    else
      -- วันที่ลงประกาศใช้เรียงหน้าแรก: คงค่าเดิมเงียบๆ (หน้าเว็บไม่เคยส่งช่องนี้)
      new.created_at := old.created_at;
      if new.owner_id is distinct from old.owner_id or new.kind is distinct from old.kind
         or new.resale_paid is distinct from old.resale_paid or new.poster_name is distinct from old.poster_name
         or new.hidden_at is distinct from old.hidden_at or new.status is distinct from old.status
         or new.has_document is distinct from old.has_document
         or new.admin_hidden is distinct from old.admin_hidden or new.admin_reason is distinct from old.admin_reason
         or new.admin_hidden_by_ban is distinct from old.admin_hidden_by_ban then
        raise exception 'แก้ไขสถานะประกาศได้ผ่านปุ่มในหน้าจัดการประกาศเท่านั้น';
      end if;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- rooms: ห้องใหม่ไม่มีเวลาติดจอง · ไม่เกิน 300 ห้อง/ประกาศ (เนื้อเดิมจาก 20261129000002)
-- ---------------------------------------------------------------------
create or replace function public.guard_room_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select kind from public.posts where id = new.post_id) = 'resale' then
    if new.ask_price is null or new.ask_price < 1 then raise exception 'กรุณาระบุมูลค่าสัญญา / ราคาขายต่อ'; end if;
    if (select count(*) from public.rooms where post_id = new.post_id) >= 1 then
      raise exception 'ประกาศขายต่อสัญญามีได้ 1 ห้อง';
    end if;
  end if;
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if (select count(*) from public.rooms where post_id = new.post_id) >= 300 then
      raise exception 'ประกาศหนึ่งมีได้สูงสุด 300 ห้อง';
    end if;
    new.created_at := now();
  end if;
  new.status := 'available';
  new.reserved_at := null;
  return new;
end $$;

create or replace function public.guard_room_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.post_id is distinct from old.post_id then raise exception 'ย้ายห้องข้ามโพสต์ไม่ได้'; end if;
    if (new.month_price is distinct from old.month_price or new.deposit is distinct from old.deposit
        or new.ask_price is distinct from old.ask_price or new.term_price is distinct from old.term_price)
       and exists (select 1 from public.requests where room_id = old.id and status in ('wait', 'stpay', 'open')) then
      raise exception 'แก้ราคาไม่ได้ระหว่างมีผู้จองห้องนี้';
    end if;
    if new.status is distinct from old.status or new.reserved_at is distinct from old.reserved_at then
      raise exception 'เปลี่ยนสถานะห้องผ่านปุ่มในหน้าจัดการประกาศเท่านั้น';
    end if;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- post_photos: ไม่เกิน 20 รูป/ประกาศ (หน้าเว็บให้ 8) กันยิงแถวซ้ำๆ ผ่าน API
-- ---------------------------------------------------------------------
create or replace function public.guard_photo_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin()
     and (select count(*) from public.post_photos where post_id = new.post_id) >= 20 then
    raise exception 'ประกาศหนึ่งมีรูปได้สูงสุด 20 รูป';
  end if;
  return new;
end $$;
revoke execute on function public.guard_photo_insert() from public, anon, authenticated;
drop trigger if exists photos_limit on public.post_photos;
create trigger photos_limit before insert on public.post_photos for each row execute function public.guard_photo_insert();

-- ---------------------------------------------------------------------
-- create_request: เบอร์ที่ไม่มีตัวเลขเลย ('abc', เลขไทย ๐๘๑…) เดิมผ่านได้ แล้ว check_profile_fields
-- ตัดอักขระที่ไม่ใช่ตัวเลขจนว่าง → profiles.phone กลายเป็น NULL (เบอร์เดิมหาย) โดยไม่ตรวจรูปแบบ
-- ตรวจด้วยกฎเดียวกับ check_profile_fields ก่อนเขียนอะไรลงฐาน (เนื้อเดิมจาก 20261130000003)
-- ---------------------------------------------------------------------
create or replace function public.create_request(p_room_id bigint, p_nickname text, p_phone text, p_line text, p_move text default null, p_budget text default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  r public.rooms; p public.posts; req public.requests; active_n int; today_n int; fee int;
  again timestamptz; mins int;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  if coalesce(trim(p_nickname), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_line), '') = '' then
    raise exception 'กรุณากรอกชื่อ เบอร์โทร และ LINE ID';
  end if;
  if regexp_replace(left(trim(p_phone), 20), '[^0-9]', '', 'g') !~ '^0[0-9]{8,9}$' then
    raise exception 'เบอร์โทรต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0';
  end if;
  select count(*) into today_n from public.requests where student_id = uid and created_at > now() - interval '24 hours';
  if today_n >= 10 then raise exception 'จองได้สูงสุด 10 ครั้งต่อวัน ลองใหม่พรุ่งนี้'; end if;
  again := public.rerequest_available_at(p_room_id);
  if again is not null then
    mins := ceil(extract(epoch from (again - now())) / 60);
    raise exception 'คุณเพิ่งจองห้องนี้ไป จองซ้ำได้อีกใน %', case when mins >= 60 then (mins / 60) || ' ชม.' || case when mins % 60 > 0 then ' ' || (mins % 60) || ' นาที' else '' end else mins || ' นาที' end
      using hint = 'cooldown';
  end if;
  select * into r from public.rooms where id = p_room_id for update;
  if not found or r.status <> 'available' then raise exception 'ห้องนี้ไม่ว่างแล้ว'; end if;
  select * into p from public.posts where id = r.post_id;
  if p.status <> 'active' or p.admin_hidden then raise exception 'ประกาศนี้ปิดชั่วคราว'; end if;
  if p.owner_id = uid then raise exception 'จองประกาศของตัวเองไม่ได้'; end if;
  if exists (select 1 from public.requests where room_id = p_room_id and status in ('wait', 'stpay')) then
    raise exception 'มีผู้สนใจกำลังจองห้องนี้อยู่';
  end if;
  if exists (select 1 from public.requests where room_id = p_room_id and status = 'open') then
    raise exception 'ห้องนี้มีผู้จองแล้ว';
  end if;
  select count(*) into active_n from public.requests where student_id = uid and status in ('wait', 'stpay');
  if active_n >= s.max_active_requests then
    raise exception 'จองค้างชำระได้พร้อมกันสูงสุด % ห้อง', s.max_active_requests;
  end if;

  fee := greatest(round(public.booking_base_price(p, r) * s.booking_rate), 1);

  update public.profiles set nickname = left(trim(p_nickname), 40), phone = left(trim(p_phone), 20), line_id = left(trim(p_line), 50) where id = uid;
  insert into public.requests (room_id, student_id, nickname, move_month, budget, status, student_deadline, student_fee)
  values (p_room_id, uid, left(trim(p_nickname), 40), left(p_move, 30), left(p_budget, 40), 'stpay',
          now() + make_interval(mins => s.booking_pay_min), fee)
  returning * into req;
  return req;
end $$;
revoke execute on function public.create_request(bigint, text, text, text, text, text) from public, anon;
grant execute on function public.create_request(bigint, text, text, text, text, text) to authenticated;
