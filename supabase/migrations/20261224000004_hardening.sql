-- ปิดช่องที่พบจากการตรวจความปลอดภัยทั้งระบบ

-- [1] สมัครสมาชิกไม่ได้ถ้าชื่อยาวเกิน 40 ตัวอักษร (เช่น ชื่อเต็มจากบัญชี Google)
--     ฟังก์ชันสมัครและหน้าเว็บให้ 120 ตัวอักษรอยู่แล้ว แต่กฎของตารางยังเป็น 40
alter table public.profiles drop constraint profiles_len;
alter table public.profiles add constraint profiles_len check (
  coalesce(length(nickname), 0) <= 120 and coalesce(length(phone), 0) <= 20 and coalesce(length(line_id), 0) <= 50
  and coalesce(length(verified_name), 0) <= 120 and coalesce(length(verify_reason), 0) <= 500 and coalesce(length(dorm_name), 0) <= 120);

-- [2] ผู้ใช้ที่ล็อกอินเขียนตรงเข้าตารางได้เฉพาะที่หน้าเว็บใช้จริง ที่เหลือต้องผ่านฟังก์ชัน
--     เดิมมีสิทธิ์เขียนทุกตารางโดยมี RLS กันอยู่ชั้นเดียว
revoke insert, update, delete on all tables in schema public from authenticated;
grant insert, update on public.posts, public.rooms to authenticated;
grant insert, delete on public.post_photos, public.favorites to authenticated;
grant update on public.profiles to authenticated;
grant insert on public.support_messages to authenticated;
grant insert, update, delete on public.blocked_terms to authenticated;   -- RLS ให้เฉพาะแอดมิน
-- ตารางใหม่ในอนาคต: อ่านได้ (RLS คุมต่อ) แต่ต้อง grant สิทธิ์เขียนเอง
alter default privileges for role postgres in schema public revoke insert, update, delete on tables from authenticated;
-- policy เก่าที่ไม่มีหน้าไหนใช้ (แอดมินซ่อนรีวิว/ปิดรายงานผ่านฟังก์ชันที่บันทึกประวัติ)
drop policy if exists "reviews: admin update" on public.reviews;
drop policy if exists "review_reports: admin update" on public.review_reports;

-- [3] ช่องที่เกี่ยวกับสิทธิ์และสถานะ แก้ตรงเข้าตารางไม่ได้แม้เป็นแอดมิน → ต้องกดผ่านหน้าแอดมินซึ่งบันทึกประวัติทุกครั้ง
create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role
       or new.verify_status is distinct from old.verify_status
       or new.verify_reason is distinct from old.verify_reason
       or new.bill_until is distinct from old.bill_until
       or new.verify_code is distinct from old.verify_code
       or new.verify_code_at is distinct from old.verify_code_at
       or new.banned_at is distinct from old.banned_at
       or new.ban_reason is distinct from old.ban_reason
       or new.banned_by is distinct from old.banned_by
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at
       -- ชื่อตามบัตร: แอดมินแก้ให้ได้จากหน้าผู้ใช้ (ค่าเดิมเก็บใน profile_changes)
       or (new.verified_name is distinct from old.verified_name and not public.is_admin()) then
      raise exception 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้';
    end if;
  end if;
  return new;
end $$;

create or replace function public.guard_post_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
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
      new.map_image_path := null;
      new.has_document := exists (select 1 from public.verifications v
        where v.user_id = new.owner_id and v.status = 'approved' and v.doc_path is not null);
    else
      -- ช่องที่หน้าเว็บไม่เคยส่ง: คงค่าเดิมเงียบๆ (วันที่ลงประกาศใช้เรียงหน้าแรก · รูปแผนที่เลิกใช้แล้ว)
      new.created_at := old.created_at;
      new.map_image_path := old.map_image_path;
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

create or replace function public.guard_post_confirm()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.status_confirmed_at := now();
      new.confirm_warned_at := null;
      new.confirm_hidden_notified_at := null;
    else
      new.status_confirmed_at := old.status_confirmed_at;
      new.confirm_warned_at := old.confirm_warned_at;
      new.confirm_hidden_notified_at := old.confirm_hidden_notified_at;
    end if;
  end if;
  return new;
end $$;

create or replace function public.guard_room_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.post_id is distinct from old.post_id then raise exception 'ย้ายห้องข้ามโพสต์ไม่ได้'; end if;
    if new.status is distinct from old.status or new.reserved_at is distinct from old.reserved_at then
      raise exception 'เปลี่ยนสถานะห้องผ่านปุ่มในหน้าจัดการประกาศเท่านั้น';
    end if;
    new.created_at := old.created_at;
    -- แก้ราคาระหว่างมีผู้จอง: แอดมินทำได้ (แก้ประกาศที่กรอกผิด · บันทึกใน admin_log)
    if (new.month_price is distinct from old.month_price or new.deposit is distinct from old.deposit
        or new.ask_price is distinct from old.ask_price or new.term_price is distinct from old.term_price)
       and exists (select 1 from public.requests where room_id = old.id and status in ('wait', 'stpay', 'open'))
       and not public.is_admin() then
      raise exception 'แก้ราคาไม่ได้ระหว่างมีผู้จองห้องนี้';
    end if;
  end if;
  return new;
end $$;

-- [4] เพดานต่อวันของคำสั่งที่สร้างแถวประวัติทุกครั้ง (กันยิงซ้ำจนฐานข้อมูลเต็ม) · ใช้ rate_hit ที่มีอยู่แล้ว
create or replace function public.log_profile_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare f text; o text; n text; changed boolean := false;
begin
  foreach f in array array['nickname', 'phone', 'line_id', 'dorm_name', 'account_type', 'verified_name'] loop
    o := to_jsonb(old) ->> f; n := to_jsonb(new) ->> f;
    if o is distinct from n then
      insert into public.profile_changes (user_id, changed_by, field, old_value, new_value) values (new.id, auth.uid(), f, o, n);
      changed := true;
    end if;
  end loop;
  if changed and auth.uid() = new.id and not public.rate_hit('profile:' || new.id, 100, interval '1 day') then
    raise exception 'แก้ข้อมูลส่วนตัวได้สูงสุด 100 ครั้งต่อวัน ลองใหม่พรุ่งนี้';
  end if;
  -- แอดมินแก้ชื่อตามบัตร → ชื่อผู้ลงประกาศในทุกประกาศของคนนี้เปลี่ยนตาม
  if new.verified_name is distinct from old.verified_name and new.verified_name is not null then
    update public.posts set poster_name = new.verified_name where owner_id = new.id;
  end if;
  return new;
end $$;

create or replace function public.log_room_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); owner uuid; rq record; who text;
begin
  select owner_id into owner from public.posts where id = new.post_id;
  who := case when uid is null then 'system' when uid = owner then 'owner' else 'admin' end;
  if who = 'owner' and not public.rate_hit('room_status:' || uid, 1000, interval '1 day') then
    raise exception 'เปลี่ยนสถานะห้องได้สูงสุด 1,000 ครั้งต่อวัน ลองใหม่พรุ่งนี้';
  end if;
  select r.id, r.created_at into rq from public.requests r
   where r.room_id = new.id and r.discount_code is not null order by r.created_at desc limit 1;
  insert into public.room_status_log (room_id, post_id, room_no, old_status, new_status, actor, changed_by, note, request_id, booked_at, reserved_at)
  values (new.id, new.post_id, new.room_no, old.status, new.status, who, uid,
          nullif(current_setting('horpak.room_note', true), ''), rq.id, rq.created_at, coalesce(old.reserved_at, new.reserved_at));
  return new;
end $$;

-- [5] บัญชีที่ถูกระงับ: เปิดกระดิ่งแล้วจุดแดงหายได้ (เดิมบันทึกเวลาอ่านไม่ได้) แต่รายงานประกาศไม่ได้
create or replace function public.guard_banned()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and exists (select 1 from public.profiles where id = auth.uid() and banned_at is not null)
     and not (tg_table_name = 'profiles' and tg_op = 'UPDATE' and to_jsonb(new) - 'notif_seen_at' = to_jsonb(old) - 'notif_seen_at') then
    raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"';
  end if;
  return coalesce(new, old);
end $$;

create or replace function public.report_post(p_post_id bigint, p_reason text, p_detail text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.posts;
begin
  perform pg_advisory_xact_lock(hashtextextended('horpak:user:' || coalesce(auth.uid()::text, ''), 0));
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบก่อนรายงาน'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้'; end if;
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

-- [6] ส่งสลิปให้ทีมงานตรวจ ต้องมีไฟล์อยู่จริง (เดิมส่งชื่อไฟล์ลอยๆ ก็ล็อกห้องไว้รอตรวจได้)
create or replace function public.submit_payment(p_kind text, p_target bigint, p_slip_path text, p_ref text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); req public.requests; pay public.payments;
begin
  perform pg_advisory_xact_lock(hashtextextended('horpak:user:' || coalesce(auth.uid()::text, ''), 0));
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  if p_kind is distinct from 'booking_fee' then raise exception 'เว็บยกเลิกค่าบริการแบบนี้แล้ว ไม่ต้องชำระ'; end if;
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> uid::text or p_slip_path ~ '\.\.'
     or not exists (select 1 from storage.objects where bucket_id = 'slips' and name = p_slip_path) then
    raise exception 'ไฟล์สลิปไม่ถูกต้อง แนบรูปสลิปใหม่อีกครั้ง';
  end if;
  select * into req from public.requests where id = p_target and student_id = uid and status = 'stpay';
  if not found then raise exception 'การจองนี้หมดเวลาชำระหรือไม่อยู่ในขั้นชำระแล้ว'; end if;
  if coalesce(req.student_fee, 0) < 1 then raise exception 'ยอดค่าจองไม่ถูกต้อง กรุณาติดต่อทีมงาน'; end if;
  if exists (select 1 from public.payments where request_id = req.id and status = 'pending') then
    raise exception 'ส่งสลิปแล้ว รอทีมงานตรวจ';
  end if;
  if (select count(*) from public.payments where payer_id = uid and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'ส่งสลิปได้สูงสุด 20 ครั้งต่อวัน';
  end if;
  insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path)
  values (uid, 'booking_fee', req.student_fee, req.id, left(coalesce(p_ref, ''), 40), p_slip_path) returning * into pay;
  return pay;
end $$;

-- [7] ข้อความ/ค่าว่าง: ไม่เลือกสิทธิ์แล้วได้ข้อความที่อ่านรู้เรื่อง · "ค่าบริการ" เลิกใช้แล้ว ตอนนี้คือ "ค่าจอง"
create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_set_role')); raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if coalesce(p_role, '') not in ('user', 'admin') then raise exception 'สิทธิ์ไม่ถูกต้อง'; end if;
  if p_user = auth.uid() then raise exception 'เปลี่ยนสิทธิ์ของตัวเองไม่ได้ (กันแอดมินคนสุดท้ายหายไป)'; end if;
  if p_role = 'admin' and exists (select 1 from public.profiles where id = p_user and banned_at is not null) then
    raise exception 'บัญชีที่ถูกระงับตั้งเป็นแอดมินไม่ได้';
  end if;
  update public.profiles set role = p_role where id = p_user;
  if not found then raise exception 'ไม่พบผู้ใช้'; end if;
  perform public.log_admin(case when p_role = 'admin' then 'role_grant_admin' else 'role_revoke_admin' end, p_user::text, '{}'::jsonb);
end $$;

create or replace function public.guard_contact()
returns trigger language plpgsql set search_path = '' as $$
declare r text; f text; v text;
  labels jsonb := '{"dorm_name":"ชื่อหอ","distance_text":"ระยะทาง","perk":"ของแถม","description":"รายละเอียดหอ","room_no":"เลขห้อง","nickname":"ชื่อเล่น","move_month":"เดือนที่ย้ายเข้า","budget":"งบประมาณ","body":"รีวิว","zone":"โซน","owner_reply":"คำตอบรีวิว"}';
begin
  foreach f in array tg_argv loop
    v := to_jsonb(new) ->> f;
    -- แก้แถวโดยไม่แตะช่องนี้ (เช่น แอดมินซ่อนรีวิว/ประกาศ, ระบบเปลี่ยนสถานะการจอง) ไม่ต้องตรวจซ้ำ
    -- ไม่งั้นข้อความเก่าที่เข้าข่ายกติกาใหม่จะทำให้แอดมินซ่อนไม่ได้ และขั้นตอนจองค้าง
    if tg_op = 'UPDATE' and v is not distinct from (to_jsonb(old) ->> f) then continue; end if;
    r := public.contact_violation(v);
    if r is not null then
      raise exception 'ช่อง "%": % · ติดต่อกันได้ผ่านเว็บหลังชำระค่าจองเท่านั้น', coalesce(labels ->> f, f), r
        using errcode = 'P0001', hint = 'contact_info';
    end if;
    r := public.spam_violation(v);
    if r is not null then
      raise exception 'ช่อง "%": %', coalesce(labels ->> f, f), r
        using errcode = 'P0001', hint = 'spam';
    end if;
  end loop;
  return new;
end $$;
