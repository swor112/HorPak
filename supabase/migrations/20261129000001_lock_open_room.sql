-- อุดช่องโหว่จากการเจาะระบบ: ห้องที่มีคนจ่ายครบแล้ว (open) ต้องขอซ้ำไม่ได้
-- ป้องกันนักศึกษาหลายคนจ่าย 1.5% ค่าห้องเดียวกัน แล้วเกิดข้อพิพาทขอเงินคืน
-- + เพิ่มให้เจ้าของปล่อยห้องคืนได้ ถ้าดีลเดิมไม่สำเร็จ (กันห้องค้างขอไม่ได้ถาวร)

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
  select * into r from public.rooms where id = p_room_id for update;
  if not found or r.status <> 'available' then raise exception 'ห้องนี้ไม่ว่างแล้ว'; end if;
  select * into p from public.posts where id = r.post_id;
  if p.status <> 'active' then raise exception 'ประกาศนี้ปิดชั่วคราว'; end if;
  if p.owner_id = uid then raise exception 'ขอติดต่อประกาศของตัวเองไม่ได้'; end if;
  -- กันล็อกซ้ำ (wait/stpay) และกันขายลูกค้าซ้ำ (open = มีคนจ่ายครบและกำลังคุยอยู่)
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

-- เจ้าของหอปล่อยห้องคืน: ดีลที่จ่ายครบแล้วไม่สำเร็จ (ผู้เช่าไม่มา) → ให้คนอื่นขอได้อีก
-- ไม่กระทบสิทธิ์ของนักศึกษาที่จ่ายไปแล้ว (เขาได้ข้อมูลติดต่อครบแล้ว) แค่ปลดล็อกห้อง
create or replace function public.reopen_room(p_room_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.rooms ro join public.posts po on po.id = ro.post_id
                 where ro.id = p_room_id and po.owner_id = auth.uid()) then
    raise exception 'ไม่พบห้องของคุณ';
  end if;
  update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now()
  where room_id = p_room_id and status = 'open';
end $$;

revoke execute on function public.create_request(bigint, text, text, text, text, text) from public, anon;
grant execute on function public.create_request(bigint, text, text, text, text, text) to authenticated;
revoke execute on function public.reopen_room(bigint) from public, anon;
grant execute on function public.reopen_room(bigint) to authenticated;
