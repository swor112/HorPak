-- =====================================================================
-- 1) ห้องที่ติดจองจากผู้จองที่ชำระค่าจองแล้ว: เจ้าของโพสต์เปลี่ยนสถานะห้องไม่ได้จนครบเวลาติดจอง
--    (reserve_hold_h ชม. ค่าเริ่มต้น 72 นับจากเวลาที่ห้องขึ้นติดจอง) · แอดมินเปลี่ยนได้เสมอ
--    ระหว่างนี้ถ้าห้องไม่ว่างจริง ลูกค้ากดขอคืนเงินเองได้ (เหตุผล "ห้องเต็ม/ไม่ว่างแล้ว")
-- 2) room_status_log: บันทึกทุกครั้งที่สถานะห้องเปลี่ยน (เจ้าของ / แอดมิน / ระบบ)
--    พร้อมเวลาที่เปลี่ยน เวลาที่ลูกค้าจอง และเวลาที่ห้องขึ้นติดจอง · แอดมินดูได้ที่หน้าแอดมิน > ประวัติสถานะห้อง
-- =====================================================================

create table if not exists public.room_status_log (
  id bigserial primary key,
  room_id bigint references public.rooms (id) on delete set null,
  post_id bigint,
  room_no text,
  old_status text not null,
  new_status text not null,
  actor text not null check (actor in ('owner', 'admin', 'system')),
  changed_by uuid,
  note text,
  request_id bigint,
  booked_at timestamptz,
  reserved_at timestamptz,
  changed_at timestamptz not null default now()
);
create index if not exists room_status_log_changed_idx on public.room_status_log (changed_at desc);
create index if not exists room_status_log_post_idx on public.room_status_log (post_id, changed_at desc);
alter table public.room_status_log enable row level security;
drop policy if exists "room_status_log: admin read" on public.room_status_log;
create policy "room_status_log: admin read" on public.room_status_log for select using ((select public.is_admin()));
revoke all on public.room_status_log from anon, authenticated;
grant select on public.room_status_log to authenticated;

-- บันทึกอัตโนมัติทุกเส้นทางที่เปลี่ยนสถานะห้อง (set_room_status, ครบเวลาติดจอง, เงินค่าจองเข้า, คืนเงินแล้ว)
create or replace function public.log_room_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); owner uuid; rq record; who text;
begin
  select owner_id into owner from public.posts where id = new.post_id;
  who := case when uid is null then 'system' when uid = owner then 'owner' else 'admin' end;
  select r.id, r.created_at into rq from public.requests r
   where r.room_id = new.id and r.discount_code is not null order by r.created_at desc limit 1;
  insert into public.room_status_log (room_id, post_id, room_no, old_status, new_status, actor, changed_by, note, request_id, booked_at, reserved_at)
  values (new.id, new.post_id, new.room_no, old.status, new.status, who, uid,
          nullif(current_setting('horpak.room_note', true), ''), rq.id, rq.created_at, coalesce(old.reserved_at, new.reserved_at));
  return new;
end $$;
revoke execute on function public.log_room_status() from public, anon, authenticated;
drop trigger if exists rooms_status_log on public.rooms;
create trigger rooms_status_log after update of status on public.rooms
  for each row when (old.status is distinct from new.status) execute function public.log_room_status();

create or replace function public.set_room_status(p_room_id bigint, p_status text, p_refund boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare ro public.rooms; hold numeric; until_ts timestamptz;
begin
  if coalesce(p_status, '') not in ('available', 'reserved', 'rented') then raise exception 'สถานะห้องไม่ถูกต้อง'; end if;
  select r.* into ro from public.rooms r join public.posts po on po.id = r.post_id
  where r.id = p_room_id and (po.owner_id = auth.uid() or public.is_admin()) for update of r;
  if not found then raise exception 'ไม่พบห้องของคุณ'; end if;

  -- ติดจองจากผู้จองที่ชำระแล้ว: เจ้าของรอครบเวลาติดจองก่อน (แอดมินข้ามได้)
  if ro.status = 'reserved' and p_status <> 'reserved' and not public.is_admin()
     and exists (select 1 from public.requests where room_id = p_room_id and status = 'open') then
    hold := coalesce((select reserve_hold_h from public.app_settings limit 1), 72);
    until_ts := coalesce(ro.reserved_at, now()) + make_interval(secs => hold * 3600);
    if until_ts > now() then
      raise exception 'ห้อง % ติดจองอยู่ เปลี่ยนสถานะได้หลังครบ % ชม. คือ % น. · ถ้าห้องไม่ว่างจริง แจ้งลูกค้าให้กดขอคืนเงิน หรือติดต่อทีมงาน',
        ro.room_no, trim(to_char(hold, 'FM999990.##')), to_char(until_ts at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI');
    end if;
  end if;

  perform set_config('horpak.room_note',
    case when ro.status = 'rented' and p_status <> 'rented' then 'เปิดรอบใหม่ การจองเดิมสำเร็จ'
         when p_status = 'available' then 'ยกเลิกการจอง/เปิดห้องว่าง'
         when p_status = 'rented' and coalesce(p_refund, false) then 'เต็ม · ลูกค้าไม่ได้ห้อง'
         when p_status = 'rented' then 'เต็ม · ลูกค้าเข้าพัก'
         else '' end, true);

  if ro.status = 'rented' and p_status <> 'rented' then
    update public.requests set status = 'done', updated_at = now() where room_id = p_room_id and status = 'open';
  elsif p_status = 'available' or (p_status = 'rented' and coalesce(p_refund, false)) then
    perform public.cancel_paid_booking(p_room_id,
      case when p_status = 'rented' then 'เจ้าของหอแจ้งว่าห้อง ' || ro.room_no || ' ที่คุณจองเต็มแล้ว'
           else 'เจ้าของหอยกเลิกการจองห้อง ' || ro.room_no end);
  end if;
  if p_status <> 'available' then
    update public.requests set status = 'expired', expire_reason = 'closed', updated_at = now()
    where room_id = p_room_id and status in ('wait', 'stpay');
  end if;
  update public.rooms set status = p_status,
    reserved_at = case when p_status = 'reserved' then case when ro.status = 'reserved' then ro.reserved_at else now() end end
  where id = p_room_id;
  perform set_config('horpak.room_note', '', true);
end $$;
revoke execute on function public.set_room_status(bigint, text, boolean) from public, anon;
grant execute on function public.set_room_status(bigint, text, boolean) to authenticated;
