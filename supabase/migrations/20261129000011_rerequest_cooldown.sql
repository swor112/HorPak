-- =====================================================================
-- กันกดล็อกห้องซ้ำ: คนเดิมขอห้องเดิมซ้ำไม่ได้ภายใน N ชม. นับจากครั้งล่าสุดที่ขอ (ค่าเริ่มต้น 8 ชม.)
-- แอดมินปรับได้ในตั้งค่าระบบ (0 = ปิด)
-- =====================================================================
alter table public.app_settings add column if not exists rerequest_cooldown_h numeric not null default 8;
alter table public.app_settings add constraint app_settings_cooldown check (rerequest_cooldown_h between 0 and 168);

-- เวลาที่ผู้ใช้คนนี้จะขอห้องนี้ได้อีก (null = ขอได้เลย) · หน้าเว็บใช้แสดงเวลานับถอยหลัง
create or replace function public.rerequest_available_at(p_room_id bigint)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(created_at) + make_interval(secs => (select rerequest_cooldown_h from public.app_settings limit 1) * 3600)
  from public.requests where student_id = auth.uid() and room_id = p_room_id
  having max(created_at) + make_interval(secs => (select rerequest_cooldown_h from public.app_settings limit 1) * 3600) > now();
$$;
revoke execute on function public.rerequest_available_at(bigint) from public, anon;
grant execute on function public.rerequest_available_at(bigint) to authenticated;

create or replace function public.create_request(p_room_id bigint, p_nickname text, p_phone text, p_line text, p_move text default null, p_budget text default null)
returns public.requests language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); s public.app_settings := public.settings();
  r public.rooms; p public.posts; req public.requests; active_n int; today_n int; o_fee int; s_fee int;
  again timestamptz; mins int;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้ · ติดต่อแอดมินได้ที่หน้า "ขอความช่วยเหลือ"'; end if;
  if coalesce(trim(p_nickname), '') = '' or coalesce(trim(p_phone), '') = '' or coalesce(trim(p_line), '') = '' then
    raise exception 'กรุณากรอกชื่อ เบอร์โทร และ LINE ID';
  end if;
  select count(*) into today_n from public.requests where student_id = uid and created_at > now() - interval '24 hours';
  if today_n >= 10 then raise exception 'ขอติดต่อได้สูงสุด 10 ครั้งต่อวัน ลองใหม่พรุ่งนี้'; end if;
  -- ขอห้องเดิมซ้ำ: ต้องเว้นระยะตามที่ตั้งไว้
  again := public.rerequest_available_at(p_room_id);
  if again is not null then
    mins := ceil(extract(epoch from (again - now())) / 60);
    raise exception 'คุณเพิ่งขอห้องนี้ไป ขอซ้ำได้อีกใน %', case when mins >= 60 then (mins / 60) || ' ชม.' || case when mins % 60 > 0 then ' ' || (mins % 60) || ' นาที' else '' end else mins || ' นาที' end
      using hint = 'cooldown';
  end if;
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

-- ตั้งค่าระบบ: เพิ่มช่องระยะเวลาขอซ้ำ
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
      max_active_requests = coalesce((p ->> 'max_active_requests')::int, max_active_requests),
      rerequest_cooldown_h = coalesce((p ->> 'rerequest_cooldown_h')::numeric, rerequest_cooldown_h)
    where id = true
    returning * into n;
  exception
    when check_violation then raise exception 'ค่าที่ใส่เกินกรอบที่อนุญาต (เช่น ค่าบริการเจ้าของหอ 0–1,000 บาท, เปอร์เซ็นต์ 0–20%%, เวลา 0.5–48 ชม., ขอซ้ำ 0–168 ชม.)';
    when invalid_text_representation then raise exception 'กรุณาใส่ตัวเลขให้ถูกต้อง';
  end;
  perform public.log_admin('settings_update', 'app_settings', jsonb_build_object('old', to_jsonb(o), 'new', to_jsonb(n)));
  return n;
end $$;
