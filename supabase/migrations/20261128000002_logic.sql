-- =====================================================================
-- หอชัวร์: กติกาทางธุรกิจ (ทำงานในฐานข้อมูล หน้าเว็บเรียกผ่าน supabase.rpc)
-- ทุกฟังก์ชันตรวจสิทธิ์เอง และคำนวณยอดเงินเอง ไม่เชื่อค่าที่หน้าเว็บส่งมา
-- =====================================================================

-- ผู้ใช้ปิดประกาศได้ผ่าน close_post() เท่านั้น (เพื่อปลดล็อกคำขอที่ค้างไปพร้อมกัน)
create or replace function public.guard_post_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.poster_name := (select verified_name from public.profiles where id = new.owner_id);
      new.resale_paid := false;
      new.status := 'active';
      new.hidden_at := null;
    elsif new.owner_id is distinct from old.owner_id or new.kind is distinct from old.kind
       or new.resale_paid is distinct from old.resale_paid or new.poster_name is distinct from old.poster_name
       or new.hidden_at is distinct from old.hidden_at or new.status is distinct from old.status then
      raise exception 'แก้ไขสถานะประกาศได้ผ่านปุ่มในหน้าจัดการประกาศเท่านั้น';
    end if;
  end if;
  return new;
end $$;

create or replace function public.settings()
returns public.app_settings language sql stable security definer set search_path = '' as $$
  select * from public.app_settings limit 1;
$$;

-- กรอบเวลา N ชม. นับเฉพาะช่วงเวลาทำการ (ค่าเริ่มต้น 08:00–20:00 เวลาไทย)
-- เช่น ขอ 18:17 กรอบ 3 ชม. → หมดเวลา 09:17 วันถัดไป
create or replace function public.business_deadline(start_at timestamptz, hours numeric)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare
  s public.app_settings := public.settings();
  d timestamp := start_at at time zone 'Asia/Bangkok';
  left_min numeric := hours * 60;
  day_open timestamp; day_close timestamp; can numeric;
begin
  while left_min > 0 loop
    day_open := date_trunc('day', d) + make_interval(hours => s.open_hour);
    day_close := date_trunc('day', d) + make_interval(hours => s.close_hour);
    if d < day_open then d := day_open; continue; end if;
    if d >= day_close then d := day_open + interval '1 day'; continue; end if;
    can := extract(epoch from day_close - d) / 60;
    if can >= left_min then
      d := d + left_min * interval '1 minute'; left_min := 0;
    else
      left_min := left_min - can; d := day_close;
    end if;
  end loop;
  return d at time zone 'Asia/Bangkok';
end $$;

-- ผู้ลงประกาศ "จ่ายไว้แล้ว" หรือยัง: เจ้าของหอ = มีรอบ 30 วันที่ยังไม่หมด · ขายต่อสัญญา = จ่าย 2% ของประกาศนั้นแล้ว
create or replace function public.post_is_paid(p public.posts)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p.kind = 'resale' then p.resale_paid
    else coalesce((select bill_until > now() from public.profiles where id = p.owner_id), false) end;
$$;

-- ห้องที่ถูกล็อกอยู่ (ให้หน้าเว็บแสดง "มีผู้สนใจกำลังติดต่อ" โดยไม่เปิดเผยว่าใครขอ)
create or replace function public.locked_room_ids()
returns setof bigint language sql stable security definer set search_path = '' as $$
  select room_id from public.requests where status in ('wait', 'stpay');
$$;

create or replace function public.log_admin(p_action text, p_target text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_log (actor_id, action, target, detail) values (auth.uid(), p_action, p_target, p_detail);
$$;

-- ---------------------------------------------------------------------
-- ยืนยันตัวตนผู้ลงประกาศ
-- ---------------------------------------------------------------------
create or replace function public.submit_verification(
  p_kind text, p_full_name text, p_phone text, p_line text, p_code text, p_selfie_path text, p_doc_path text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); vid bigint; st text;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  select verify_status into st from public.profiles where id = uid;
  if st in ('pending', 'approved') then raise exception 'ส่งข้อมูลแล้ว หรือยืนยันตัวตนแล้ว'; end if;
  if coalesce(trim(p_full_name), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_line), '') = '' then
    raise exception 'กรุณากรอกชื่อ เบอร์โทร และ LINE ID';
  end if;
  -- รูปต้องอยู่ในโฟลเดอร์ของผู้ใช้เอง
  if p_selfie_path is null or split_part(p_selfie_path, '/', 1) <> uid::text
     or (p_doc_path is not null and split_part(p_doc_path, '/', 1) <> uid::text) then
    raise exception 'ไฟล์ไม่ถูกต้อง';
  end if;
  if p_kind = 'resale' and p_doc_path is null then raise exception 'กรุณาแนบสัญญาเช่า'; end if;
  insert into public.verifications (user_id, kind, full_name, phone, line_id, code, selfie_path, doc_path)
  values (uid, p_kind, trim(p_full_name), trim(p_phone), trim(p_line), p_code, p_selfie_path, p_doc_path)
  returning id into vid;
  update public.profiles set verify_status = 'pending', phone = trim(p_phone), line_id = trim(p_line) where id = uid;
  return vid;
end $$;

-- แอดมินอนุมัติ / ไม่อนุมัติ · หลังตรวจ หน้าเว็บฝั่งเซิร์ฟเวอร์ต้องลบไฟล์รูปบัตรออกจาก storage (PDPA)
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

-- ---------------------------------------------------------------------
-- คำขอติดต่อ (นักศึกษา)
-- ---------------------------------------------------------------------
create or replace function public.create_request(
  p_room_id bigint, p_nickname text, p_phone text, p_line text, p_move text default null, p_budget text default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  r public.rooms; p public.posts; req public.requests; active_n int;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if coalesce(trim(p_nickname), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_line), '') = '' then
    raise exception 'กรุณากรอกชื่อ เบอร์โทร และ LINE ID';
  end if;
  -- ล็อกแถวห้องไว้ กันสองคนกดพร้อมกัน
  select * into r from public.rooms where id = p_room_id for update;
  if not found or r.status <> 'available' then raise exception 'ห้องนี้ไม่ว่างแล้ว'; end if;
  select * into p from public.posts where id = r.post_id;
  if p.status <> 'active' then raise exception 'ประกาศนี้ปิดชั่วคราว'; end if;
  if p.owner_id = uid then raise exception 'ขอติดต่อประกาศของตัวเองไม่ได้'; end if;
  if exists (select 1 from public.requests where room_id = p_room_id and status in ('wait', 'stpay')) then
    raise exception 'มีผู้สนใจกำลังติดต่อห้องนี้อยู่';
  end if;
  select count(*) into active_n from public.requests where student_id = uid and status in ('wait', 'stpay');
  if active_n >= s.max_active_requests then
    raise exception 'ขอติดต่อได้พร้อมกันสูงสุด % ห้อง', s.max_active_requests;
  end if;

  update public.profiles set nickname = trim(p_nickname), phone = trim(p_phone), line_id = trim(p_line) where id = uid;

  if public.post_is_paid(p) then
    insert into public.requests (room_id, student_id, nickname, move_month, budget, status, student_deadline)
    values (p_room_id, uid, trim(p_nickname), p_move, p_budget, 'stpay', public.business_deadline(now(), s.pay_window_h))
    returning * into req;
  else
    insert into public.requests (room_id, student_id, nickname, move_month, budget, status, owner_deadline)
    values (p_room_id, uid, trim(p_nickname), p_move, p_budget, 'wait',
            public.business_deadline(now(), case when p.kind = 'rent' then s.owner_window_h else s.pay_window_h end))
    returning * into req;
  end if;
  return req;
end $$;

create or replace function public.cancel_request(p_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.requests set status = 'cancelled', cancel_reason = p_reason, updated_at = now()
  where id = p_id and student_id = auth.uid() and status in ('wait', 'stpay');
  if not found then raise exception 'ยกเลิกคำขอนี้ไม่ได้'; end if;
end $$;

-- ข้อมูลติดต่ออีกฝ่าย: ได้เฉพาะเมื่อจ่ายครบทั้งสองฝ่าย (status = open)
create or replace function public.get_request_contact(p_id bigint)
returns table (name text, phone text, line_id text, discount_code text)
language plpgsql stable security definer set search_path = '' as $$
declare req public.requests; p public.posts;
begin
  select * into req from public.requests where id = p_id;
  if not found or req.status <> 'open' then raise exception 'ยังไม่สามารถดูข้อมูลติดต่อได้'; end if;
  select po.* into p from public.rooms ro join public.posts po on po.id = ro.post_id where ro.id = req.room_id;
  if auth.uid() = req.student_id then
    return query select p.poster_name, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = p.owner_id;
  elsif auth.uid() = p.owner_id then
    return query select req.nickname, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = req.student_id;
  else
    raise exception 'ไม่มีสิทธิ์';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- ชำระเงิน: ผู้ใช้แนบสลิป → แอดมินตรวจ → ระบบเลื่อนสถานะให้อัตโนมัติ
-- ---------------------------------------------------------------------
create or replace function public.submit_payment(p_kind text, p_target bigint, p_slip_path text, p_ref text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  amt int; v_post bigint; v_req bigint; p public.posts; req public.requests; ro public.rooms; pay public.payments;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> uid::text then raise exception 'ไฟล์สลิปไม่ถูกต้อง'; end if;

  if p_kind = 'owner_cycle' then
    if not exists (select 1 from public.posts where owner_id = uid and kind = 'rent' and status <> 'closed') then
      raise exception 'ยังไม่มีประกาศหอพัก';
    end if;
    amt := s.seller_fee;
  elsif p_kind = 'resale_fee' then
    select * into p from public.posts where id = p_target and owner_id = uid and kind = 'resale';
    if not found then raise exception 'ไม่พบประกาศ'; end if;
    if p.resale_paid then raise exception 'ชำระค่าบริการประกาศนี้แล้ว'; end if;
    select * into ro from public.rooms where post_id = p.id order by id limit 1;
    amt := round(ro.deposit * s.resale_rate);
    v_post := p.id;
  elsif p_kind = 'student_fee' then
    select * into req from public.requests where id = p_target and student_id = uid and status = 'stpay';
    if not found then raise exception 'คำขอนี้ยังไม่ถึงขั้นชำระ'; end if;
    select * into ro from public.rooms where id = req.room_id;
    select * into p from public.posts where id = ro.post_id;
    amt := round((case when p.kind = 'resale' then coalesce(ro.ask_price, ro.month_price) else ro.month_price end) * s.student_rate);
    v_req := req.id;
  else
    raise exception 'ประเภทการชำระไม่ถูกต้อง';
  end if;

  if exists (select 1 from public.payments where payer_id = uid and kind = p_kind and status = 'pending'
             and post_id is not distinct from v_post and request_id is not distinct from v_req) then
    raise exception 'มีสลิปที่รอตรวจอยู่แล้ว';
  end if;

  insert into public.payments (payer_id, kind, amount, post_id, request_id, ref, slip_path)
  values (uid, p_kind, amt, v_post, v_req, p_ref, p_slip_path) returning * into pay;
  return pay;
end $$;

create or replace function public.admin_review_payment(p_id bigint, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare pay public.payments; s public.app_settings := public.settings();
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน'; end if;
  select * into pay from public.payments where id = p_id and status = 'pending' for update;
  if not found then raise exception 'ไม่พบสลิปที่รอตรวจ'; end if;

  update public.payments set status = case when p_approve then 'approved' else 'rejected' end,
    reject_reason = p_reason, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  perform public.log_admin(case when p_approve then 'payment_approve' else 'payment_reject' end, p_id::text,
    jsonb_build_object('kind', pay.kind, 'amount', pay.amount, 'reason', p_reason));
  if not p_approve then return; end if;

  if pay.kind = 'owner_cycle' then
    -- เปิด/ต่อรอบ 30 วัน แล้วเลื่อนทุกคำขอที่รอเจ้าของหอนี้ไปขั้นนักศึกษาจ่าย
    update public.profiles set bill_until = greatest(coalesce(bill_until, now()), now()) + make_interval(days => s.bill_days)
    where id = pay.payer_id;
    update public.requests rq set status = 'stpay', student_deadline = public.business_deadline(now(), s.pay_window_h), updated_at = now()
    from public.rooms ro join public.posts po on po.id = ro.post_id
    where rq.room_id = ro.id and po.owner_id = pay.payer_id and po.kind = 'rent' and rq.status = 'wait';
  elsif pay.kind = 'resale_fee' then
    update public.posts set resale_paid = true where id = pay.post_id;
    update public.requests rq set status = 'stpay', student_deadline = public.business_deadline(now(), s.pay_window_h), updated_at = now()
    from public.rooms ro where rq.room_id = ro.id and ro.post_id = pay.post_id and rq.status = 'wait';
  elsif pay.kind = 'student_fee' then
    update public.requests set status = 'open', updated_at = now(),
      discount_code = 'HS' || id || upper(substr(md5(random()::text), 1, 4))
    where id = pay.request_id and status = 'stpay';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- จัดการประกาศ (ผู้ลงประกาศ)
-- ---------------------------------------------------------------------
-- ยืนยันประกาศหลังถูกปิดชั่วคราว: เจ้าของหอเปิดทุกประกาศกลับมา · ขายต่อสัญญาเปิดเฉพาะประกาศนั้น
create or replace function public.confirm_posts(p_post_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.posts;
begin
  select * into p from public.posts where id = p_post_id and owner_id = auth.uid();
  if not found then raise exception 'ไม่พบประกาศ'; end if;
  if p.kind = 'rent' then
    update public.posts set status = 'active', hidden_at = null where owner_id = p.owner_id and kind = 'rent' and status = 'hidden';
  else
    update public.posts set status = 'active', hidden_at = null where id = p.id and status = 'hidden';
  end if;
end $$;

-- ปิดประกาศ (เช่าแล้ว / มีคนรับช่วงแล้ว): คำขอที่ค้างอยู่หมดอายุ
create or replace function public.close_post(p_post_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.posts set status = 'closed' where id = p_post_id and owner_id = auth.uid() and status <> 'closed';
  if not found then raise exception 'ไม่พบประกาศ'; end if;
  update public.requests rq set status = 'expired', expire_reason = 'closed', updated_at = now()
  from public.rooms ro where rq.room_id = ro.id and ro.post_id = p_post_id and rq.status in ('wait', 'stpay');
end $$;

-- ห้องเดียวในโพสต์ถูกเช่าแล้ว (โพสต์หลายห้อง)
create or replace function public.mark_room_rented(p_room_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.rooms ro set status = 'rented' from public.posts po
  where ro.id = p_room_id and po.id = ro.post_id and po.owner_id = auth.uid();
  if not found then raise exception 'ไม่พบห้อง'; end if;
  update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now()
  where room_id = p_room_id and status in ('wait', 'stpay');
end $$;

-- ---------------------------------------------------------------------
-- รีวิว: เฉพาะคนที่ติดต่อสำเร็จ (คำขอ open) · 1 คำขอ = 1 รีวิว
-- ---------------------------------------------------------------------
create or replace function public.add_review(p_request_id bigint, p_stars int, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare req public.requests; v_post bigint;
begin
  select * into req from public.requests where id = p_request_id and student_id = auth.uid() and status = 'open';
  if not found then raise exception 'รีวิวได้เฉพาะห้องที่ติดต่อผ่านเว็บสำเร็จแล้ว'; end if;
  select post_id into v_post from public.rooms where id = req.room_id;
  insert into public.reviews (post_id, request_id, author_id, stars, body)
  values (v_post, req.id, req.student_id, p_stars, trim(p_body));
end $$;

-- ---------------------------------------------------------------------
-- ตรวจหมดเวลา (pg_cron เรียกทุกนาที)
-- ---------------------------------------------------------------------
create or replace function public.expire_due()
returns void language plpgsql security definer set search_path = '' as $$
declare rq record;
begin
  -- 1) ผู้ลงประกาศไม่จ่ายทันเวลา (ข้ามถ้ามีสลิปส่งมาก่อนหมดเวลาและยังรอตรวจ)
  for rq in
    select r.id, r.room_id, po.id as post_id, po.kind, po.owner_id
    from public.requests r join public.rooms ro on ro.id = r.room_id join public.posts po on po.id = ro.post_id
    where r.status = 'wait' and r.owner_deadline <= now()
      and not exists (select 1 from public.payments pa where pa.status = 'pending' and pa.created_at <= r.owner_deadline
        and ((po.kind = 'rent' and pa.kind = 'owner_cycle' and pa.payer_id = po.owner_id)
          or (po.kind = 'resale' and pa.kind = 'resale_fee' and pa.post_id = po.id)))
    for update of r
  loop
    if rq.kind = 'rent' then
      -- เจ้าของหอ: ปิดทุกประกาศของบัญชี และคืนสิทธิ์ทุกคำขอที่รอเจ้าของหอนี้
      update public.posts set status = 'hidden', hidden_at = now() where owner_id = rq.owner_id and kind = 'rent' and status = 'active';
      update public.requests r2 set status = 'expired', expire_reason = 'owner', updated_at = now()
      from public.rooms ro2 join public.posts po2 on po2.id = ro2.post_id
      where r2.room_id = ro2.id and po2.owner_id = rq.owner_id and po2.kind = 'rent' and r2.status = 'wait';
    else
      update public.posts set status = 'hidden', hidden_at = now() where id = rq.post_id and status = 'active';
      update public.requests set status = 'expired', expire_reason = 'owner', updated_at = now() where id = rq.id and status = 'wait';
    end if;
  end loop;

  -- 2) นักศึกษาไม่จ่าย 1.5% ทันเวลา: ห้องกลับมาให้คนอื่นขอได้ทันที (ไม่ซ่อน)
  update public.requests r set status = 'expired', expire_reason = 'student', updated_at = now()
  where r.status = 'stpay' and r.student_deadline <= now()
    and not exists (select 1 from public.payments pa where pa.status = 'pending' and pa.kind = 'student_fee'
      and pa.request_id = r.id and pa.created_at <= r.student_deadline);
end $$;

-- ---------------------------------------------------------------------
-- สิทธิ์เรียกฟังก์ชัน: ปิดทั้งหมดก่อน แล้วเปิดเฉพาะที่จำเป็น
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.business_deadline(timestamptz, numeric) to anon, authenticated;
grant execute on function public.locked_room_ids() to anon, authenticated;
grant execute on function public.settings() to anon, authenticated;
-- is_admin / is_verified ใช้ใน RLS ที่คนยังไม่ล็อกอิน (anon) ก็ผ่านด้วย จึงต้องเรียกได้ (คืน false เสมอสำหรับ anon)
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_verified() to anon, authenticated;
grant execute on function public.post_is_paid(public.posts) to anon, authenticated;
grant execute on function public.submit_verification(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.admin_review_verification(bigint, boolean, text) to authenticated;
grant execute on function public.create_request(bigint, text, text, text, text, text) to authenticated;
grant execute on function public.cancel_request(bigint, text) to authenticated;
grant execute on function public.get_request_contact(bigint) to authenticated;
grant execute on function public.submit_payment(text, bigint, text, text) to authenticated;
grant execute on function public.admin_review_payment(bigint, boolean, text) to authenticated;
grant execute on function public.confirm_posts(bigint) to authenticated;
grant execute on function public.close_post(bigint) to authenticated;
grant execute on function public.mark_room_rented(bigint) to authenticated;
grant execute on function public.add_review(bigint, int, text) to authenticated;
-- expire_due, log_admin, trigger functions: เรียกได้เฉพาะระบบ

alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
