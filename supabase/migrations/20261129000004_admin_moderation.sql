-- =====================================================================
-- สิทธิ์แอดมินเต็มรูปแบบ + ระงับบัญชี + ข้อความช่วยเหลือ + ยืนยัน 2 ชั้น (2FA)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) แอดมินต้องผ่านการยืนยัน 2 ชั้น (aal2) และต้องไม่ถูกระงับ ถึงจะใช้สิทธิ์แอดมินได้
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists banned_at timestamptz;
alter table public.profiles add column if not exists ban_reason text;
alter table public.profiles add column if not exists banned_by uuid references public.profiles (id);
alter table public.profiles add constraint profiles_ban_len check (coalesce(length(ban_reason), 0) <= 500);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and banned_at is null)
     and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

create or replace function public.is_banned()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and banned_at is not null);
$$;

-- ผู้ใช้แก้สถานะระงับของตัวเองไม่ได้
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
       or new.banned_at is distinct from old.banned_at
       or new.ban_reason is distinct from old.ban_reason
       or new.banned_by is distinct from old.banned_by
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at then
      raise exception 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 2) บัญชีที่ถูกระงับ: ล็อกอินและดูได้ แต่ทำรายการใดๆ ไม่ได้ (ยกเว้นส่งข้อความหาแอดมิน)
--    บังคับด้วย trigger ทุกตารางที่ผู้ใช้เขียนได้ (รวมถึงผ่านฟังก์ชัน)
-- ---------------------------------------------------------------------
create or replace function public.guard_banned()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and exists (select 1 from public.profiles where id = auth.uid() and banned_at is not null) then
    raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"';
  end if;
  return coalesce(new, old);
end $$;

create trigger posts_banned before insert or update or delete on public.posts for each row execute function public.guard_banned();
create trigger rooms_banned before insert or update or delete on public.rooms for each row execute function public.guard_banned();
create trigger photos_banned before insert or update or delete on public.post_photos for each row execute function public.guard_banned();
create trigger requests_banned before insert or update on public.requests for each row execute function public.guard_banned();
create trigger payments_banned before insert or update on public.payments for each row execute function public.guard_banned();
create trigger verifications_banned before insert or update on public.verifications for each row execute function public.guard_banned();
create trigger reviews_banned before insert or update on public.reviews for each row execute function public.guard_banned();
create trigger profiles_banned before update on public.profiles for each row execute function public.guard_banned();

drop policy "storage: upload own folder" on storage.objects;
create policy "storage: upload own folder" on storage.objects for insert to authenticated
  with check (
    not (select public.is_banned())
    and name !~ '\.\.'
    and (
      (bucket_id = 'room-photos' and (select public.is_admin()))
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and (
          (bucket_id = 'room-photos' and (select public.is_verified()) and public.storage_quota_ok('room-photos'))
          or (bucket_id = 'id-verification' and public.storage_quota_ok('id-verification'))
          or (bucket_id = 'slips' and public.storage_quota_ok('slips'))
        ))));
drop policy "storage: delete own photos or admin" on storage.objects;
create policy "storage: delete own photos or admin" on storage.objects for delete to authenticated
  using ((bucket_id = 'room-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())))
    or (bucket_id in ('id-verification', 'slips') and (select public.is_admin())));

-- ---------------------------------------------------------------------
-- 3) แอดมินซ่อนโพสต์ (เจ้าของเปิดเองไม่ได้)
-- ---------------------------------------------------------------------
alter table public.posts add column if not exists admin_hidden boolean not null default false;
alter table public.posts add column if not exists admin_reason text;
alter table public.posts add column if not exists admin_hidden_by_ban boolean not null default false;
alter table public.posts add constraint posts_admin_reason_len check (coalesce(length(admin_reason), 0) <= 500);

create or replace function public.guard_post_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.poster_name := (select verified_name from public.profiles where id = new.owner_id);
      new.resale_paid := false;
      new.status := 'active';
      new.hidden_at := null;
      new.admin_hidden := false;
      new.admin_reason := null;
      new.admin_hidden_by_ban := false;
      new.has_document := exists (select 1 from public.verifications v
        where v.user_id = new.owner_id and v.status = 'approved' and v.doc_path is not null);
    elsif new.owner_id is distinct from old.owner_id or new.kind is distinct from old.kind
       or new.resale_paid is distinct from old.resale_paid or new.poster_name is distinct from old.poster_name
       or new.hidden_at is distinct from old.hidden_at or new.status is distinct from old.status
       or new.has_document is distinct from old.has_document
       or new.admin_hidden is distinct from old.admin_hidden or new.admin_reason is distinct from old.admin_reason
       or new.admin_hidden_by_ban is distinct from old.admin_hidden_by_ban then
      raise exception 'แก้ไขสถานะประกาศได้ผ่านปุ่มในหน้าจัดการประกาศเท่านั้น';
    end if;
  end if;
  return new;
end $$;

drop policy "posts: public active" on public.posts;
create policy "posts: public active" on public.posts for select
  using ((status = 'active' and not admin_hidden) or owner_id = (select auth.uid()) or (select public.is_admin()));
drop policy "rooms: visible with post" on public.rooms;
create policy "rooms: visible with post" on public.rooms for select
  using (exists (select 1 from public.posts p where p.id = post_id
    and ((p.status = 'active' and not p.admin_hidden) or p.owner_id = (select auth.uid()) or (select public.is_admin()))));
drop policy "photos: visible with post" on public.post_photos;
create policy "photos: visible with post" on public.post_photos for select
  using (exists (select 1 from public.posts p where p.id = post_id
    and ((p.status = 'active' and not p.admin_hidden) or p.owner_id = (select auth.uid()) or (select public.is_admin()))));

-- แอดมินแก้ห้อง/รูปของโพสต์ใดก็ได้
drop policy "rooms: owner insert" on public.rooms;
create policy "rooms: owner insert" on public.rooms for insert to authenticated
  with check ((select public.is_admin()) or exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())));
drop policy "rooms: owner update" on public.rooms;
create policy "rooms: owner update" on public.rooms for update to authenticated
  using ((select public.is_admin()) or exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())))
  with check ((select public.is_admin()) or exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())));
drop policy "photos: owner insert" on public.post_photos;
create policy "photos: owner insert" on public.post_photos for insert to authenticated
  with check ((select public.is_admin()) or (
    split_part(path, '/', 1) = (select auth.uid())::text
    and exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid()))));
drop policy "photos: owner delete" on public.post_photos;
create policy "photos: owner delete" on public.post_photos for delete to authenticated
  using ((select public.is_admin()) or exists (select 1 from public.posts p where p.id = post_id and p.owner_id = (select auth.uid())));

-- เจ้าของ "ยืนยันประกาศ" เปิดได้เฉพาะที่ระบบซ่อน ไม่ใช่ที่แอดมินซ่อน
create or replace function public.confirm_posts(p_post_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.posts;
begin
  select * into p from public.posts where id = p_post_id and owner_id = auth.uid();
  if not found then raise exception 'ไม่พบประกาศ'; end if;
  if p.admin_hidden then raise exception 'ประกาศนี้ถูกแอดมินซ่อน · เหตุผล: % · ติดต่อแอดมินที่หน้า "ขอความช่วยเหลือ"', p.admin_reason; end if;
  if p.kind = 'rent' then
    update public.posts set status = 'active', hidden_at = null where owner_id = p.owner_id and kind = 'rent' and status = 'hidden' and not admin_hidden;
  else
    update public.posts set status = 'active', hidden_at = null where id = p.id and status = 'hidden';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4) ค่าบริการล็อกไว้ตอนสร้างคำขอ: แอดมินเปลี่ยนราคาภายหลังไม่กระทบคนที่กำลังจ่ายอยู่
-- ---------------------------------------------------------------------
alter table public.requests add column if not exists owner_fee int;
alter table public.requests add column if not exists student_fee int;

create or replace function public.create_request(
  p_room_id bigint, p_nickname text, p_phone text, p_line text, p_move text default null, p_budget text default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  r public.rooms; p public.posts; req public.requests; active_n int; today_n int; o_fee int; s_fee int;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  if coalesce(trim(p_nickname), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_line), '') = '' then
    raise exception 'กรุณากรอกชื่อ เบอร์โทร และ LINE ID';
  end if;
  select count(*) into today_n from public.requests where student_id = uid and created_at > now() - interval '24 hours';
  if today_n >= 10 then raise exception 'ขอติดต่อได้สูงสุด 10 ครั้งต่อวัน ลองใหม่พรุ่งนี้'; end if;
  select * into r from public.rooms where id = p_room_id for update;
  if not found or r.status <> 'available' then raise exception 'ห้องนี้ไม่ว่างแล้ว'; end if;
  select * into p from public.posts where id = r.post_id;
  if p.status <> 'active' or p.admin_hidden then raise exception 'ประกาศนี้ปิดชั่วคราว'; end if;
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

  o_fee := case when p.kind = 'rent' then s.seller_fee else round(r.deposit * s.resale_rate) end;
  s_fee := round((case when p.kind = 'resale' then coalesce(r.ask_price, r.month_price) else r.month_price end) * s.student_rate);

  update public.profiles set nickname = left(trim(p_nickname), 40), phone = left(trim(p_phone), 20), line_id = left(trim(p_line), 50) where id = uid;

  if public.post_is_paid(p) then
    insert into public.requests (room_id, student_id, nickname, move_month, budget, status, student_deadline, owner_fee, student_fee)
    values (p_room_id, uid, left(trim(p_nickname), 40), left(p_move, 30), left(p_budget, 40), 'stpay',
            public.business_deadline(now(), s.pay_window_h), o_fee, s_fee)
    returning * into req;
  else
    insert into public.requests (room_id, student_id, nickname, move_month, budget, status, owner_deadline, owner_fee, student_fee)
    values (p_room_id, uid, left(trim(p_nickname), 40), left(p_move, 30), left(p_budget, 40), 'wait',
            public.business_deadline(now(), case when p.kind = 'rent' then s.owner_window_h else s.pay_window_h end), o_fee, s_fee)
    returning * into req;
  end if;
  return req;
end $$;

create or replace function public.submit_payment(p_kind text, p_target bigint, p_slip_path text, p_ref text)
returns public.payments language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  amt int; v_post bigint; v_req bigint; p public.posts; req public.requests; ro public.rooms; pay public.payments;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> uid::text or p_slip_path ~ '\.\.' then
    raise exception 'ไฟล์สลิปไม่ถูกต้อง';
  end if;

  if p_kind = 'owner_cycle' then
    if not exists (select 1 from public.posts where owner_id = uid and kind = 'rent' and status <> 'closed') then
      raise exception 'ยังไม่มีประกาศหอพัก';
    end if;
    -- ใช้ราคาที่ล็อกไว้ในคำขอที่รอเก่าที่สุด (ถ้ามี) ไม่งั้นใช้ราคาปัจจุบัน
    select rq.owner_fee into amt from public.requests rq join public.rooms r2 on r2.id = rq.room_id join public.posts p2 on p2.id = r2.post_id
      where p2.owner_id = uid and p2.kind = 'rent' and rq.status = 'wait' and rq.owner_fee is not null order by rq.created_at limit 1;
    amt := coalesce(amt, s.seller_fee);
  elsif p_kind = 'resale_fee' then
    select * into p from public.posts where id = p_target and owner_id = uid and kind = 'resale';
    if not found then raise exception 'ไม่พบประกาศ'; end if;
    if p.resale_paid then raise exception 'ชำระค่าบริการประกาศนี้แล้ว'; end if;
    select * into ro from public.rooms where post_id = p.id order by id limit 1;
    select rq.owner_fee into amt from public.requests rq where rq.room_id = ro.id and rq.status = 'wait' and rq.owner_fee is not null order by rq.created_at limit 1;
    amt := coalesce(amt, round(ro.deposit * s.resale_rate));
    v_post := p.id;
  elsif p_kind = 'student_fee' then
    select * into req from public.requests where id = p_target and student_id = uid and status = 'stpay';
    if not found then raise exception 'คำขอนี้ยังไม่ถึงขั้นชำระ'; end if;
    select * into ro from public.rooms where id = req.room_id;
    select * into p from public.posts where id = ro.post_id;
    amt := coalesce(req.student_fee,
      round((case when p.kind = 'resale' then coalesce(ro.ask_price, ro.month_price) else ro.month_price end) * s.student_rate));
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

-- ---------------------------------------------------------------------
-- 5) ตั้งค่าระบบ: แก้ได้เฉพาะผ่านฟังก์ชันแอดมิน (มีกรอบตัวเลข + บันทึกค่าเก่า/ใหม่)
-- ---------------------------------------------------------------------
alter table public.app_settings add constraint app_settings_bounds check (
  seller_fee between 0 and 1000 and bill_days between 1 and 365
  and student_rate between 0 and 0.2 and resale_rate between 0 and 0.2
  and owner_window_h between 0.5 and 48 and pay_window_h between 0.5 and 48
  and open_hour between 0 and 23 and close_hour between 1 and 24 and close_hour > open_hour
  and max_active_requests between 1 and 10);
drop policy if exists "settings: admin update" on public.app_settings;

create or replace function public.admin_update_settings(p jsonb)
returns public.app_settings language plpgsql security definer set search_path = '' as $$
declare o public.app_settings; n public.app_settings;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select * into o from public.app_settings limit 1;
  begin
    update public.app_settings set
      seller_fee = coalesce((p ->> 'seller_fee')::int, seller_fee),
      bill_days = coalesce((p ->> 'bill_days')::int, bill_days),
      student_rate = coalesce((p ->> 'student_rate')::numeric, student_rate),
      resale_rate = coalesce((p ->> 'resale_rate')::numeric, resale_rate),
      owner_window_h = coalesce((p ->> 'owner_window_h')::numeric, owner_window_h),
      pay_window_h = coalesce((p ->> 'pay_window_h')::numeric, pay_window_h),
      open_hour = coalesce((p ->> 'open_hour')::int, open_hour),
      close_hour = coalesce((p ->> 'close_hour')::int, close_hour),
      max_active_requests = coalesce((p ->> 'max_active_requests')::int, max_active_requests)
    where id = true
    returning * into n;
  exception
    when check_violation then raise exception 'ค่าที่ใส่เกินกรอบที่อนุญาต (เช่น ค่าบริการเจ้าของหอ 0–1,000 บาท, เปอร์เซ็นต์ 0–20%%, เวลา 0.5–48 ชม.)';
    when invalid_text_representation then raise exception 'กรุณาใส่ตัวเลขให้ถูกต้อง';
  end;
  perform public.log_admin('settings_update', 'app_settings', jsonb_build_object('old', to_jsonb(o), 'new', to_jsonb(n)));
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 6) จัดการประกาศ / รีวิว
-- ---------------------------------------------------------------------
create or replace function public.admin_hide_post(p_post_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'กรุณาระบุเหตุผล (เจ้าของประกาศจะเห็น)'; end if;
  update public.posts set admin_hidden = true, admin_hidden_by_ban = false, admin_reason = left(trim(p_reason), 500) where id = p_post_id;
  if not found then raise exception 'ไม่พบประกาศ'; end if;
  update public.requests rq set status = 'expired', expire_reason = 'closed', updated_at = now()
  from public.rooms ro where rq.room_id = ro.id and ro.post_id = p_post_id and rq.status in ('wait', 'stpay');
  perform public.log_admin('post_hide', p_post_id::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.admin_unhide_post(p_post_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  update public.posts set admin_hidden = false, admin_hidden_by_ban = false, admin_reason = null where id = p_post_id;
  if not found then raise exception 'ไม่พบประกาศ'; end if;
  perform public.log_admin('post_unhide', p_post_id::text, '{}'::jsonb);
end $$;

-- ลบถาวร: ทำได้เฉพาะโพสต์ที่ไม่มีประวัติการเงิน (มีแล้วให้ใช้ซ่อนแทน เพื่อเก็บหลักฐาน)
create or replace function public.admin_delete_post(p_post_id bigint)
returns text[] language plpgsql security definer set search_path = '' as $$
declare p public.posts; paths text[];
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select * into p from public.posts where id = p_post_id;
  if not found then raise exception 'ไม่พบประกาศ'; end if;
  if exists (select 1 from public.payments pa where pa.post_id = p_post_id
             or pa.request_id in (select rq.id from public.requests rq join public.rooms ro on ro.id = rq.room_id where ro.post_id = p_post_id)) then
    raise exception 'โพสต์นี้มีประวัติการชำระเงิน ลบไม่ได้ (เก็บเป็นหลักฐาน) ให้ใช้ "ซ่อน" แทน';
  end if;
  select coalesce(array_agg(path), '{}') into paths from public.post_photos where post_id = p_post_id;
  delete from public.posts where id = p_post_id;
  perform public.log_admin('post_delete', p_post_id::text, jsonb_build_object('dorm_name', p.dorm_name, 'owner_id', p.owner_id, 'kind', p.kind));
  return paths; -- หน้าเว็บนำไปลบไฟล์รูปออกจาก storage
end $$;

create or replace function public.admin_set_review_hidden(p_id bigint, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  update public.reviews set hidden = p_hidden where id = p_id;
  if not found then raise exception 'ไม่พบรีวิว'; end if;
  perform public.log_admin(case when p_hidden then 'review_hide' else 'review_unhide' end, p_id::text, '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 7) จัดการผู้ใช้: ค้นหา, ระงับ/ยกเลิกระงับ, ตั้ง/ถอดสิทธิ์แอดมิน
-- ---------------------------------------------------------------------
create or replace function public.admin_list_users(p_search text default '', p_limit int default 50)
returns table (id uuid, email text, role text, verify_status text, verified_name text, banned_at timestamptz,
               ban_reason text, created_at timestamptz, last_sign_in_at timestamptz, posts bigint, mfa boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  return query
    select pr.id, u.email::text, pr.role, pr.verify_status, pr.verified_name, pr.banned_at, pr.ban_reason, pr.created_at, u.last_sign_in_at,
      (select count(*) from public.posts po where po.owner_id = pr.id),
      exists (select 1 from auth.mfa_factors f where f.user_id = pr.id and f.status = 'verified')
    from public.profiles pr join auth.users u on u.id = pr.id
    where coalesce(p_search, '') = '' or u.email ilike '%' || p_search || '%' or pr.verified_name ilike '%' || p_search || '%'
       or pr.nickname ilike '%' || p_search || '%' or pr.phone ilike '%' || p_search || '%'
    order by (pr.banned_at is not null) desc, pr.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

create or replace function public.admin_ban_user(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_user = auth.uid() then raise exception 'ระงับบัญชีตัวเองไม่ได้'; end if;
  if (select role from public.profiles where id = p_user) = 'admin' then raise exception 'ต้องถอดสิทธิ์แอดมินของบัญชีนี้ก่อน จึงจะระงับได้'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'กรุณาระบุเหตุผล (ผู้ใช้จะเห็น)'; end if;
  update public.profiles set banned_at = now(), ban_reason = left(trim(p_reason), 500), banned_by = auth.uid() where id = p_user;
  if not found then raise exception 'ไม่พบผู้ใช้'; end if;
  -- ซ่อนประกาศทั้งหมด และยกเลิกคำขอที่ค้าง (ทั้งที่เขาขอ และที่คนอื่นขอห้องของเขา) คืนสิทธิ์ให้อีกฝ่าย
  update public.posts set admin_hidden = true, admin_hidden_by_ban = true, admin_reason = 'บัญชีผู้ลงประกาศถูกระงับ'
    where owner_id = p_user and not admin_hidden;
  update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now()
    where status in ('wait', 'stpay') and (student_id = p_user or room_id in
      (select ro.id from public.rooms ro join public.posts po on po.id = ro.post_id where po.owner_id = p_user));
  perform public.log_admin('user_ban', p_user::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.admin_unban_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  update public.profiles set banned_at = null, ban_reason = null, banned_by = null where id = p_user;
  if not found then raise exception 'ไม่พบผู้ใช้'; end if;
  update public.posts set admin_hidden = false, admin_hidden_by_ban = false, admin_reason = null
    where owner_id = p_user and admin_hidden_by_ban;
  perform public.log_admin('user_unban', p_user::text, '{}'::jsonb);
end $$;

create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_role not in ('user', 'admin') then raise exception 'สิทธิ์ไม่ถูกต้อง'; end if;
  if p_user = auth.uid() then raise exception 'เปลี่ยนสิทธิ์ของตัวเองไม่ได้ (กันแอดมินคนสุดท้ายหายไป)'; end if;
  if p_role = 'admin' and exists (select 1 from public.profiles where id = p_user and banned_at is not null) then
    raise exception 'บัญชีที่ถูกระงับตั้งเป็นแอดมินไม่ได้';
  end if;
  update public.profiles set role = p_role where id = p_user;
  if not found then raise exception 'ไม่พบผู้ใช้'; end if;
  perform public.log_admin(case when p_role = 'admin' then 'role_grant_admin' else 'role_revoke_admin' end, p_user::text, '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 8) ข้อความช่วยเหลือ (ผู้ใช้ ↔ แอดมิน) · คนที่ถูกระงับก็ส่งได้
-- ---------------------------------------------------------------------
create table public.support_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  from_admin boolean not null default false,
  admin_id uuid references public.profiles (id),
  body text not null check (length(btrim(body)) between 1 and 2000),
  read_by_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.support_messages (user_id, created_at);
create index on public.support_messages (read_by_admin) where not from_admin;
alter table public.support_messages enable row level security;

create policy "support: own or admin read" on public.support_messages for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "support: user send" on public.support_messages for insert to authenticated
  with check (user_id = (select auth.uid()) and not from_admin and admin_id is null and not read_by_admin);

create or replace function public.guard_support_rate()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.from_admin and (select count(*) from public.support_messages
      where user_id = new.user_id and not from_admin and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'ส่งข้อความได้สูงสุด 30 ข้อความต่อวัน';
  end if;
  return new;
end $$;
create trigger support_rate before insert on public.support_messages for each row execute function public.guard_support_rate();

create or replace function public.admin_reply_support(p_user uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'กรุณาพิมพ์ข้อความ'; end if;
  insert into public.support_messages (user_id, from_admin, admin_id, body, read_by_admin)
  values (p_user, true, auth.uid(), left(trim(p_body), 2000), true);
  update public.support_messages set read_by_admin = true where user_id = p_user and not from_admin;
end $$;

create or replace function public.admin_support_threads()
returns table (user_id uuid, email text, banned boolean, last_body text, last_at timestamptz, last_from_admin boolean, unread bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  return query
    select m.user_id, u.email::text, (pr.banned_at is not null),
      (select s2.body from public.support_messages s2 where s2.user_id = m.user_id order by s2.created_at desc limit 1),
      max(m.created_at),
      (select s3.from_admin from public.support_messages s3 where s3.user_id = m.user_id order by s3.created_at desc limit 1),
      count(*) filter (where not m.from_admin and not m.read_by_admin)
    from public.support_messages m join auth.users u on u.id = m.user_id join public.profiles pr on pr.id = m.user_id
    group by m.user_id, u.email, pr.banned_at
    order by count(*) filter (where not m.from_admin and not m.read_by_admin) desc, max(m.created_at) desc;
end $$;

-- ---------------------------------------------------------------------
-- 9) สิทธิ์เรียกฟังก์ชัน
-- ---------------------------------------------------------------------
revoke execute on function public.guard_banned() from public, anon, authenticated;
revoke execute on function public.guard_support_rate() from public, anon, authenticated;
revoke execute on function public.guard_post_write() from public, anon, authenticated;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_banned() to anon, authenticated;
do $$ declare f text; begin
  foreach f in array array[
    'public.admin_update_settings(jsonb)', 'public.admin_hide_post(bigint, text)', 'public.admin_unhide_post(bigint)',
    'public.admin_delete_post(bigint)', 'public.admin_set_review_hidden(bigint, boolean)', 'public.admin_list_users(text, int)',
    'public.admin_ban_user(uuid, text)', 'public.admin_unban_user(uuid)', 'public.admin_set_role(uuid, text)',
    'public.admin_reply_support(uuid, text)', 'public.admin_support_threads()', 'public.confirm_posts(bigint)',
    'public.create_request(bigint, text, text, text, text, text)', 'public.submit_payment(text, bigint, text, text)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
