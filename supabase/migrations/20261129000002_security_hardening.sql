-- =====================================================================
-- แก้จุดเสี่ยงจากการตรวจความปลอดภัยรอบ 2
-- =====================================================================

-- ---------------------------------------------------------------------
-- [7] จำกัดความยาวข้อความ กันยัดข้อมูลขนาดใหญ่ทำฐานข้อมูลบวม/หน้าเว็บพัง
-- ---------------------------------------------------------------------
alter table public.profiles
  add constraint profiles_len check (
    coalesce(length(nickname), 0) <= 40 and coalesce(length(phone), 0) <= 20
    and coalesce(length(line_id), 0) <= 50 and coalesce(length(verified_name), 0) <= 120
    and coalesce(length(verify_reason), 0) <= 500 and coalesce(length(dorm_name), 0) <= 120);
alter table public.verifications
  add constraint verifications_len check (
    length(full_name) <= 120 and length(phone) <= 20 and length(line_id) <= 50 and length(code) <= 20
    and coalesce(length(reason), 0) <= 500 and coalesce(length(selfie_path), 0) <= 300 and coalesce(length(doc_path), 0) <= 300);
alter table public.posts
  add constraint posts_len check (
    length(zone) <= 40 and length(dorm_name) between 1 and 120 and length(poster_name) <= 120
    and coalesce(length(map_url), 0) <= 500 and coalesce(length(map_image_path), 0) <= 300
    and coalesce(length(distance_text), 0) <= 120 and coalesce(length(perk), 0) <= 120
    and water_rate <= 1000 and elec_rate <= 1000);
alter table public.rooms
  add constraint rooms_len check (
    length(room_no) between 1 and 20 and month_price <= 1000000 and coalesce(term_price, 0) <= 10000000
    and deposit <= 1000000 and extra_cost <= 1000000 and coalesce(ask_price, 0) <= 1000000);
alter table public.requests
  add constraint requests_len check (
    length(nickname) between 1 and 40 and coalesce(length(move_month), 0) <= 30
    and coalesce(length(budget), 0) <= 40 and coalesce(length(cancel_reason), 0) <= 100);
alter table public.payments
  add constraint payments_len check (length(ref) <= 40 and length(slip_path) <= 300 and coalesce(length(reject_reason), 0) <= 500);

-- ---------------------------------------------------------------------
-- [8] path รูปห้องต้องอยู่ในโฟลเดอร์ของเจ้าของเอง และห้ามมี ".."
-- ---------------------------------------------------------------------
alter table public.post_photos add constraint post_photos_path check (path !~ '\.\.' and length(path) <= 300);
drop policy "photos: owner insert" on public.post_photos;
create policy "photos: owner insert" on public.post_photos for insert to authenticated
  with check (
    split_part(path, '/', 1) = (select auth.uid())::text
    and exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())));

-- ---------------------------------------------------------------------
-- [6] จำกัดการอัปโหลดไฟล์ต่อคน กันพื้นที่เต็ม
--     รูปห้อง: เฉพาะคนที่ยืนยันตัวตนแล้ว สูงสุด 300 ไฟล์ · รูปบัตร 10 ไฟล์ · สลิป 100 ไฟล์
-- ---------------------------------------------------------------------
create or replace function public.storage_quota_ok(p_bucket text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects
          where bucket_id = p_bucket and (storage.foldername(name))[1] = (select auth.uid())::text)
    < case p_bucket when 'room-photos' then 300 when 'id-verification' then 10 when 'slips' then 100 else 0 end;
$$;
drop policy "storage: upload own folder" on storage.objects;
create policy "storage: upload own folder" on storage.objects for insert to authenticated
  with check (
    (storage.foldername(name))[1] = (select auth.uid())::text
    and name !~ '\.\.'
    and (
      (bucket_id = 'room-photos' and (select public.is_verified()) and public.storage_quota_ok('room-photos'))
      or (bucket_id = 'id-verification' and public.storage_quota_ok('id-verification'))
      or (bucket_id = 'slips' and public.storage_quota_ok('slips'))
    ));

-- ---------------------------------------------------------------------
-- [3] รหัสยืนยันตัวตนสร้างที่เซิร์ฟเวอร์ (ผู้ใช้เลือกเองไม่ได้)
--     กันคนเอารูปคู่บัตรที่ขโมยมา แล้วตั้งรหัสให้ตรงกับในรูป
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists verify_code text;
alter table public.profiles add column if not exists verify_code_at timestamptz;

-- รหัสใช้ได้ 24 ชม. เกินแล้วออกรหัสใหม่
create or replace function public.get_verify_code()
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); c text; t timestamptz;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  select verify_code, verify_code_at into c, t from public.profiles where id = uid;
  if c is null or t < now() - interval '24 hours' then
    c := 'HS-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
    update public.profiles set verify_code = c, verify_code_at = now() where id = uid;
  end if;
  return c;
end $$;

-- ส่งยืนยันตัวตน: ใช้รหัสจากเซิร์ฟเวอร์เท่านั้น · จำกัด 3 ครั้ง/วัน
create or replace function public.submit_verification(
  p_kind text, p_full_name text, p_phone text, p_line text, p_code text, p_selfie_path text, p_doc_path text default null)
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
     or (p_doc_path is not null and (split_part(p_doc_path, '/', 1) <> uid::text or p_doc_path ~ '\.\.')) then
    raise exception 'ไฟล์ไม่ถูกต้อง';
  end if;
  if p_kind not in ('rent', 'resale') then raise exception 'ประเภทไม่ถูกต้อง'; end if;
  if p_kind = 'resale' and p_doc_path is null then raise exception 'กรุณาแนบสัญญาเช่า'; end if;
  insert into public.verifications (user_id, kind, full_name, phone, line_id, code, selfie_path, doc_path)
  values (uid, p_kind, trim(p_full_name), trim(p_phone), trim(p_line), srv_code, p_selfie_path, p_doc_path)
  returning id into vid;
  -- ส่งแล้วออกรหัสใหม่ครั้งหน้า (รหัสเดิมใช้ซ้ำไม่ได้)
  update public.profiles set verify_status = 'pending', phone = trim(p_phone), line_id = trim(p_line),
    verify_code = null, verify_code_at = null where id = uid;
  return vid;
end $$;

-- ผู้ใช้แก้รหัสยืนยันเองไม่ได้
create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() and current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role
       or new.verify_status is distinct from old.verify_status
       or new.verified_name is distinct from old.verified_name
       or new.verify_reason is distinct from old.verify_reason
       or new.bill_until is distinct from old.bill_until
       or new.verify_code is distinct from old.verify_code
       or new.verify_code_at is distinct from old.verify_code_at
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at then
      raise exception 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- [1] ห้ามแก้ราคา/เงินประกันระหว่างมีคำขอค้าง หรือหลังจ่ายค่าบริการขายต่อแล้ว
--     กันการแก้เงินประกันเป็น 0 ก่อนจ่าย 2% แล้วค่อยแก้กลับ
-- ---------------------------------------------------------------------
create or replace function public.guard_room_update()
returns trigger language plpgsql set search_path = '' as $$
declare locked boolean; paid boolean;
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.post_id is distinct from old.post_id then raise exception 'ย้ายห้องข้ามโพสต์ไม่ได้'; end if;
    if new.month_price is distinct from old.month_price or new.deposit is distinct from old.deposit
       or new.ask_price is distinct from old.ask_price or new.term_price is distinct from old.term_price then
      select exists (select 1 from public.requests where room_id = old.id and status in ('wait', 'stpay', 'open')) into locked;
      select resale_paid into paid from public.posts where id = old.post_id;
      if locked then raise exception 'แก้ราคาไม่ได้ระหว่างมีผู้สนใจกำลังติดต่อ'; end if;
      if paid then raise exception 'แก้ราคา/เงินประกันไม่ได้หลังชำระค่าบริการแล้ว'; end if;
    end if;
    -- เปลี่ยนสถานะห้องให้ใช้ปุ่ม "ปล่อยเช่าแล้ว" (จะปลดคำขอที่ค้างให้ด้วย)
    if new.status is distinct from old.status then raise exception 'เปลี่ยนสถานะห้องผ่านปุ่มในหน้าจัดการประกาศเท่านั้น'; end if;
  end if;
  return new;
end $$;
create trigger rooms_guard before update on public.rooms for each row execute function public.guard_room_update();

-- ห้องขายต่อสัญญาต้องมีเงินประกัน > 0 (ไม่งั้นค่าบริการ 2% = 0)
create or replace function public.guard_room_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select kind from public.posts where id = new.post_id) = 'resale' then
    if new.deposit <= 0 then raise exception 'ขายต่อสัญญาต้องระบุเงินประกันมากกว่า 0'; end if;
    if new.ask_price is null then raise exception 'กรุณาระบุราคาขายต่อ'; end if;
    if (select count(*) from public.rooms where post_id = new.post_id) >= 1 then
      raise exception 'ประกาศขายต่อสัญญามีได้ 1 ห้อง';
    end if;
  end if;
  new.status := 'available';
  return new;
end $$;
create trigger rooms_guard_insert before insert on public.rooms for each row execute function public.guard_room_insert();

-- ---------------------------------------------------------------------
-- [1] ยอดชำระต้องมากกว่า 0 เสมอ
-- [5] จำกัดการขอติดต่อ 10 ครั้ง/วัน ต่อนักศึกษา (กันสแปมป่วนหอ)
-- ---------------------------------------------------------------------
create or replace function public.submit_payment(p_kind text, p_target bigint, p_slip_path text, p_ref text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  amt int; v_post bigint; v_req bigint; p public.posts; req public.requests; ro public.rooms; pay public.payments;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> uid::text or p_slip_path ~ '\.\.' then
    raise exception 'ไฟล์สลิปไม่ถูกต้อง';
  end if;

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

  if amt is null or amt < 1 then raise exception 'ยอดค่าบริการไม่ถูกต้อง กรุณาติดต่อทีมงาน'; end if;

  if exists (select 1 from public.payments where payer_id = uid and kind = p_kind and status = 'pending'
             and post_id is not distinct from v_post and request_id is not distinct from v_req) then
    raise exception 'มีสลิปที่รอตรวจอยู่แล้ว';
  end if;
  if (select count(*) from public.payments where payer_id = uid and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'ส่งสลิปได้สูงสุด 20 ครั้งต่อวัน';
  end if;

  insert into public.payments (payer_id, kind, amount, post_id, request_id, ref, slip_path)
  values (uid, p_kind, amt, v_post, v_req, left(coalesce(p_ref, ''), 40), p_slip_path) returning * into pay;
  return pay;
end $$;

create or replace function public.create_request(
  p_room_id bigint, p_nickname text, p_phone text, p_line text, p_move text default null, p_budget text default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  r public.rooms; p public.posts; req public.requests; active_n int; today_n int;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if coalesce(trim(p_nickname), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_line), '') = '' then
    raise exception 'กรุณากรอกชื่อ เบอร์โทร และ LINE ID';
  end if;
  select count(*) into today_n from public.requests where student_id = uid and created_at > now() - interval '24 hours';
  if today_n >= 10 then raise exception 'ขอติดต่อได้สูงสุด 10 ครั้งต่อวัน ลองใหม่พรุ่งนี้'; end if;
  select * into r from public.rooms where id = p_room_id for update;
  if not found or r.status <> 'available' then raise exception 'ห้องนี้ไม่ว่างแล้ว'; end if;
  select * into p from public.posts where id = r.post_id;
  if p.status <> 'active' then raise exception 'ประกาศนี้ปิดชั่วคราว'; end if;
  if p.owner_id = uid then raise exception 'ขอติดต่อประกาศของตัวเองไม่ได้'; end if;
  if exists (select 1 from public.requests where room_id = p_room_id and status in ('wait', 'stpay')) then
    raise exception 'มีผู้สนใจกำลังติดต่อห้องนี้อยู่';
  end if;
  if exists (select 1 from public.requests where room_id = p_room_id and status = 'open') then
    raise exception 'ห้องนี้มีผู้ติดต่อสำเร็จแล้ว กำลังรอผลการเข้าพัก';
  end if;
  select count(*) into active_n from public.requests where student_id = uid and status in ('wait', 'stpay');
  if active_n >= s.max_active_requests then
    raise exception 'ขอติดต่อได้พร้อมกันสูงสุด % ห้อง', s.max_active_requests;
  end if;

  update public.profiles set nickname = left(trim(p_nickname), 40), phone = left(trim(p_phone), 20), line_id = left(trim(p_line), 50) where id = uid;

  if public.post_is_paid(p) then
    insert into public.requests (room_id, student_id, nickname, move_month, budget, status, student_deadline)
    values (p_room_id, uid, left(trim(p_nickname), 40), left(p_move, 30), left(p_budget, 40), 'stpay', public.business_deadline(now(), s.pay_window_h))
    returning * into req;
  else
    insert into public.requests (room_id, student_id, nickname, move_month, budget, status, owner_deadline)
    values (p_room_id, uid, left(trim(p_nickname), 40), left(p_move, 30), left(p_budget, 40), 'wait',
            public.business_deadline(now(), case when p.kind = 'rent' then s.owner_window_h else s.pay_window_h end))
    returning * into req;
  end if;
  return req;
end $$;

-- ---------------------------------------------------------------------
-- [2] นักศึกษาที่จ่ายแล้วยังดูข้อมูลติดต่อได้ตลอด แม้เจ้าของจะปล่อยห้องคืน
--     และเจ้าของปล่อยห้องคืนได้หลังผ่านไป 3 วันเท่านั้น (กันขายลูกค้าซ้ำทันที)
-- ---------------------------------------------------------------------
create or replace function public.get_request_contact(p_id bigint)
returns table (name text, phone text, line_id text, discount_code text)
language plpgsql stable security definer set search_path = '' as $$
declare req public.requests; p public.posts;
begin
  select * into req from public.requests where id = p_id;
  -- discount_code ถูกตั้งตอนจ่ายครบเท่านั้น จึงใช้บอกว่าเคยจ่ายครบแล้ว
  if not found or req.discount_code is null or req.status not in ('open', 'expired') then
    raise exception 'ยังไม่สามารถดูข้อมูลติดต่อได้';
  end if;
  select po.* into p from public.rooms ro join public.posts po on po.id = ro.post_id where ro.id = req.room_id;
  if auth.uid() = req.student_id then
    return query select p.poster_name, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = p.owner_id;
  elsif auth.uid() = p.owner_id then
    return query select req.nickname, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = req.student_id;
  else
    raise exception 'ไม่มีสิทธิ์';
  end if;
end $$;

create or replace function public.reopen_room(p_room_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.rooms ro join public.posts po on po.id = ro.post_id
                 where ro.id = p_room_id and po.owner_id = auth.uid()) then
    raise exception 'ไม่พบห้องของคุณ';
  end if;
  if exists (select 1 from public.requests where room_id = p_room_id and status = 'open' and updated_at > now() - interval '3 days') then
    raise exception 'ปล่อยห้องคืนได้หลังผู้ติดต่อชำระครบแล้ว 3 วัน (ให้เวลาผู้เช่ามาดูห้อง)';
  end if;
  update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now()
  where room_id = p_room_id and status = 'open';
end $$;

-- ---------------------------------------------------------------------
-- [9] ปิดฟังก์ชันภายในที่ไม่จำเป็นต้องเรียกจากภายนอก
--     (ฟังก์ชันอื่นที่เรียกใช้ภายใน ทำงานด้วยสิทธิ์เจ้าของฐานข้อมูลอยู่แล้ว)
-- ---------------------------------------------------------------------
revoke execute on function public.post_is_paid(public.posts) from public, anon, authenticated;
revoke execute on function public.settings() from public, anon, authenticated;
revoke execute on function public.business_deadline(timestamptz, numeric) from public, anon, authenticated;
revoke execute on function public.storage_quota_ok(text) from public, anon;
grant execute on function public.storage_quota_ok(text) to authenticated;
revoke execute on function public.guard_room_update() from public, anon, authenticated;
revoke execute on function public.guard_room_insert() from public, anon, authenticated;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;
revoke execute on function public.get_verify_code() from public, anon;
grant execute on function public.get_verify_code() to authenticated;
revoke execute on function public.submit_verification(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_verification(text, text, text, text, text, text, text) to authenticated;
revoke execute on function public.submit_payment(text, bigint, text, text) from public, anon;
grant execute on function public.submit_payment(text, bigint, text, text) to authenticated;
revoke execute on function public.create_request(bigint, text, text, text, text, text) from public, anon;
grant execute on function public.create_request(bigint, text, text, text, text, text) to authenticated;
revoke execute on function public.get_request_contact(bigint) from public, anon;
grant execute on function public.get_request_contact(bigint) to authenticated;
revoke execute on function public.reopen_room(bigint) from public, anon;
grant execute on function public.reopen_room(bigint) to authenticated;
