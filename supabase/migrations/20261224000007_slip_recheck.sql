-- สลิปของคนที่จ่ายจริงต้องไม่หลุด
-- 1) ธนาคารส่งข้อมูลช้า (SlipOK 1010/1009) หรือ SlipOK ไม่ตอบ → ระบบตรวจซ้ำเองตามเวลาที่ธนาคารบอก สูงสุด 5 ครั้ง แล้วค่อยให้ทีมงานดู
-- 2) โอนแล้วแต่หมดเวลาล็อกห้อง → ส่งสลิปได้ทั้งแบบตรวจอัตโนมัติและให้ทีมงานตรวจ (booking_confirm ตัดสินว่าจองได้หรือให้ขอคืนเงิน)
-- 3) ทีมงานกดสลิป "ไม่ผ่าน" → ผู้จองได้แจ้งเตือนพร้อมเหตุผล (เดิมเหตุผลเก็บไว้แต่ไม่มีใครเห็น)

alter table public.payments
  add column if not exists recheck_at timestamptz,
  add column if not exists recheck_tries smallint not null default 0;
comment on column public.payments.recheck_at is 'เวลาที่ระบบจะส่งสลิปใบนี้ให้ SlipOK ตรวจซ้ำเอง · ว่าง = รอทีมงานตรวจ';
create index if not exists payments_recheck_idx on public.payments (recheck_at) where status = 'pending' and recheck_at is not null;

-- ตั้งเวลาตรวจซ้ำ (p_minutes) หรือเลิกตรวจซ้ำแล้วรอทีมงาน (p_minutes ว่าง) · คืนเวลาที่จะตรวจซ้ำ
create or replace function public.slip_recheck_set(p_payment_id bigint, p_check jsonb, p_minutes integer default null)
returns timestamptz language sql security definer set search_path = '' as $$
  update public.payments set
    slip_check = coalesce(slip_check, '{}') || coalesce(p_check, '{}')
      || case when p_minutes is not null and recheck_tries >= 5
              then jsonb_build_object('note', concat_ws(' · ', p_check ->> 'note', 'ตรวจซ้ำครบ 5 ครั้งแล้ว')) else '{}' end,
    recheck_at = case when p_minutes is not null and recheck_tries < 5
                      then now() + make_interval(mins => least(greatest(p_minutes, 1), 60)) end
  where id = p_payment_id and status = 'pending'
  returning recheck_at;
$$;

-- หยิบสลิปที่ถึงเวลาตรวจซ้ำ · เลื่อนเวลาออกไป 10 นาทีก่อน: ถ้าฟังก์ชันล่มกลางทาง รอบหน้าจะหยิบใหม่เอง (ครั้งที่ 5 ไม่หยิบต่อ รอทีมงาน)
create or replace function public.slip_recheck_claim(p_limit integer default 5)
returns table(payment_id bigint, payer_id uuid, request_id bigint, slip_path text, amount integer, tries integer)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as materialized (
    select d.id from public.payments d where d.status = 'pending' and d.recheck_at <= now()
    order by d.recheck_at limit least(greatest(p_limit, 1), 20) for update skip locked)
  update public.payments p set recheck_tries = p.recheck_tries + 1,
    recheck_at = case when p.recheck_tries + 1 < 5 then now() + interval '10 minutes' end
  from due where p.id = due.id
  returning p.id, p.payer_id, p.request_id, p.slip_path, p.amount, p.recheck_tries::integer;
end $$;

-- เนื้อเดิมจาก 20261130000003 · เพิ่ม: ตรวจซ้ำผ่าน = อนุมัติใบเดิม · สลิปที่ส่งช้าให้ทีมงานตรวจได้ด้วย
create or replace function public.booking_record_slip(p_user uuid, p_request_id bigint, p_slip_path text, p_auto boolean,
  p_trans_ref text default null, p_amount integer default null, p_check jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare req public.requests; pay public.payments; res text;
begin
  if p_slip_path is null or split_part(p_slip_path, '/', 1) <> p_user::text or p_slip_path ~ '\.\.' then
    raise exception 'ไฟล์สลิปไม่ถูกต้อง';
  end if;
  select * into req from public.requests where id = p_request_id and student_id = p_user for update;
  if not found then raise exception 'ไม่พบการจองนี้'; end if;
  if req.status = 'open' then raise exception 'การจองนี้ชำระแล้ว'; end if;
  -- รับสลิปที่ส่งช้าได้ถ้าหมดเวลาเพราะยังไม่ได้ชำระ (booking_confirm ตัดสินต่อว่าจองได้หรือคืนเงิน)
  if not (req.status = 'stpay' or (req.status = 'expired' and req.expire_reason = 'student')) then
    raise exception 'การจองนี้หมดเวลาชำระแล้ว กดจองใหม่ได้';
  end if;
  if p_auto and (p_amount is null or p_amount <> req.student_fee) then
    raise exception 'ยอดเงินในสลิปไม่ตรงกับค่าจอง % บาท', req.student_fee;
  end if;
  if not p_auto and exists (select 1 from public.payments where request_id = req.id and status = 'approved') then
    raise exception 'การจองนี้ชำระแล้ว ถ้าห้องไม่ว่าง กดขอคืนเงินได้ที่หน้าการจองของฉัน';
  end if;

  begin
    if p_auto then
      -- สลิปใบที่รอตรวจอยู่ ตรวจซ้ำแล้วผ่าน: อนุมัติใบเดิม
      update public.payments set status = 'approved', verified_by = 'slipok', reviewed_at = now(), recheck_at = null,
        ref = left(coalesce(p_trans_ref, ref), 40), slip_trans_ref = nullif(left(p_trans_ref, 100), ''), slip_check = p_check
      where request_id = req.id and status = 'pending' and slip_path = p_slip_path
      returning * into pay;
    end if;
    if pay.id is null then
      if exists (select 1 from public.payments where request_id = req.id and status = 'pending') then
        if not p_auto then raise exception 'ส่งสลิปแล้ว รอทีมงานตรวจ'; end if;
        -- เคยส่งให้แอดมินตรวจไว้ แล้วตรวจอัตโนมัติผ่านทีหลัง: ปิดใบเก่า
        update public.payments set status = 'rejected', reject_reason = 'ระบบตรวจสลิปใบใหม่ผ่านแล้ว', reviewed_at = now()
        where request_id = req.id and status = 'pending';
      end if;
      insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path, status, verified_by,
                                   slip_trans_ref, slip_check, reviewed_at)
      values (p_user, 'booking_fee', req.student_fee, req.id, left(coalesce(p_trans_ref, 'HS' || req.id), 40), p_slip_path,
              case when p_auto then 'approved' else 'pending' end, case when p_auto then 'slipok' end,
              nullif(left(p_trans_ref, 100), ''), p_check, case when p_auto then now() end)
      returning * into pay;
    end if;
  exception when unique_violation then
    raise exception 'สลิปนี้ถูกใช้จองไปแล้ว' using hint = 'duplicate';
  end;

  if not p_auto then return jsonb_build_object('status', 'pending', 'payment_id', pay.id); end if;
  res := public.booking_confirm(pay.id);
  return jsonb_build_object('status', res, 'payment_id', pay.id);
end $$;

revoke execute on function public.slip_recheck_set(bigint, jsonb, integer), public.slip_recheck_claim(integer),
  public.booking_record_slip(uuid, bigint, text, boolean, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.slip_recheck_set(bigint, jsonb, integer), public.slip_recheck_claim(integer),
  public.booking_record_slip(uuid, bigint, text, boolean, text, integer, jsonb) to service_role;

-- เนื้อเดิมจาก 20261224000004 · เพิ่ม: หมดเวลาแล้วยังส่งสลิปให้ทีมงานตรวจได้ (ใช้เมื่อฟังก์ชันตรวจสลิปไม่ตอบ)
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
  select * into req from public.requests where id = p_target and student_id = uid
    and (status = 'stpay' or (status = 'expired' and expire_reason = 'student'));
  if not found then raise exception 'การจองนี้หมดเวลาชำระหรือไม่อยู่ในขั้นชำระแล้ว'; end if;
  if coalesce(req.student_fee, 0) < 1 then raise exception 'ยอดค่าจองไม่ถูกต้อง กรุณาติดต่อทีมงาน'; end if;
  if exists (select 1 from public.payments where request_id = req.id and status = 'pending') then
    raise exception 'ส่งสลิปแล้ว รอทีมงานตรวจ';
  end if;
  if exists (select 1 from public.payments where request_id = req.id and status = 'approved') then
    raise exception 'การจองนี้ชำระแล้ว ถ้าห้องไม่ว่าง กดขอคืนเงินได้ที่หน้าการจองของฉัน';
  end if;
  if (select count(*) from public.payments where payer_id = uid and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'ส่งสลิปได้สูงสุด 20 ครั้งต่อวัน';
  end if;
  insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path)
  values (uid, 'booking_fee', req.student_fee, req.id, left(coalesce(p_ref, ''), 40), p_slip_path) returning * into pay;
  return pay;
end $$;

-- ทีมงานกดสลิปไม่ผ่าน → บอกเหตุผลผู้จอง (ใบที่ระบบปิดเองเพราะใบใหม่ผ่านแล้ว ไม่มี reviewed_by จึงไม่แจ้ง)
create or replace function public.notif_on_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare what text;
begin
  if new.status <> 'rejected' or old.status = 'rejected' or new.reviewed_by is null or new.kind <> 'booking_fee' then return new; end if;
  select ' · ' || po.dorm_name || ' ห้อง ' || ro.room_no into what
  from public.requests rq join public.rooms ro on ro.id = rq.room_id join public.posts po on po.id = ro.post_id where rq.id = new.request_id;
  perform public.notify(new.payer_id, 'booking', 'สลิปไม่ผ่านการตรวจ' || coalesce(what, ''),
    'เหตุผล: ' || coalesce(nullif(trim(new.reject_reason), ''), 'ไม่ได้ระบุ') || ' · แนบสลิปใหม่ได้ที่หน้าการจองของฉัน'
    || ' · ถ้าโอนเงินไปแล้วจริง อย่าโอนซ้ำ แจ้งทีมงานที่หน้าขอความช่วยเหลือ รหัส HS' || coalesce(new.request_id::text, '-'), '/mine');
  return new;
end $$;
revoke execute on function public.notif_on_payment() from public, anon, authenticated;
drop trigger if exists payments_notif on public.payments;
create trigger payments_notif after update of status on public.payments for each row execute function public.notif_on_payment();

-- เนื้อเดิมจาก 20261201000005 · เพิ่ม: หมดเวลาแล้วแต่โอนไปแล้ว ต้องรู้ว่าแนบสลิปที่ไหน
create or replace function public.notif_on_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare po public.posts; ro public.rooms; what text;
begin
  if new.status is not distinct from old.status then return new; end if;
  select * into ro from public.rooms where id = new.room_id;
  select * into po from public.posts where id = ro.post_id;
  what := po.dorm_name || ' ห้อง ' || ro.room_no;
  if new.status = 'open' then
    perform public.notify(new.student_id, 'booking', 'จองสำเร็จ · ' || what,
      'ห้องขึ้นติดจองแล้ว ดูเบอร์และ LINE เจ้าของโพสต์ได้เลย รหัสการจอง ' || coalesce(new.discount_code, ''), '/p/' || po.id || '?room=' || ro.id);
    perform public.notify(po.owner_id, 'booking', 'มีคนจอง ' || what,
      'คุณ' || new.nickname || ' ชำระค่าจอง ' || coalesce(new.student_fee, 0) || ' บาทแล้ว ดูเบอร์และ LINE ผู้จองได้ที่ประกาศของฉัน', '/seller');
  elsif new.status = 'expired' and old.status = 'open' and new.discount_code is not null then
    perform public.notify(new.student_id, 'booking', 'การจองถูกยกเลิก · ' || what,
      'ห้องไม่ว่างแล้ว ทีมงานจะคืนค่าจอง ' || coalesce(new.student_fee, 0) || ' บาทเต็มจำนวน', '/mine');
  elsif new.status = 'expired' and old.status = 'stpay' and new.expire_reason = 'student' then
    perform public.notify(new.student_id, 'booking', 'หมดเวลาชำระค่าจอง · ' || what,
      'ห้องกลับมาให้คนอื่นจองแล้ว ถ้ายังสนใจกดจองใหม่ได้ · ถ้าโอนเงินไปแล้ว อย่าโอนซ้ำ แนบสลิปได้ที่หน้าการจองของฉัน', '/p/' || po.id || '?room=' || ro.id);
  end if;
  return new;
end $$;

-- ทุกนาที ถ้ามีสลิปถึงเวลาตรวจซ้ำ ให้เรียก Edge Function "slip" (ใช้รหัสลับของตัวตั้งเวลาชุดเดียวกับงาน PDPA · ไม่มีสลิปรอ = ไม่เรียก)
select cron.schedule('horpak-slip-recheck', '* * * * *', $cron$
  select net.http_post(
    url := 'https://nlzxexjbkdphovlnnwso.supabase.co/functions/v1/slip',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'pdpa_cron_key')),
    body := '{"action":"recheck"}'::jsonb,
    timeout_milliseconds := 60000)
  where exists (select 1 from public.payments where status = 'pending' and recheck_at <= now());
$cron$);
