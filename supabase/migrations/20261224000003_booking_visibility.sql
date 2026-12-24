-- การจองต้องเปิดดูได้เสมอ แม้ประกาศถูกปิด ถูกซ่อน หรือเจ้าของไม่ได้กดยืนยันสถานะห้อง
-- เดิมหน้า "การจองของฉัน" อ่านชื่อหอจากตาราง posts ตรงๆ แต่กฎการมองเห็นซ่อนประกาศแบบนั้นไว้ จึงได้ค่าว่างแล้วทั้งหน้าล่ม
-- คนที่ชำระค่าจองแล้วเลยดูเบอร์เจ้าของ รหัสการจอง และปุ่มขอคืนเงินไม่ได้

-- [1] การจองของผู้เรียกเท่านั้น พร้อมชื่อหอ/เลขห้องที่เขาเห็นอยู่แล้วตอนจอง
--     post_visible = คนทั่วไปยังเปิดหน้าประกาศได้ (เงื่อนไขเดียวกับ policy "posts: public active")
create or replace function public.my_bookings(p_status text default null)
returns table (
  id bigint, room_id bigint, created_at timestamptz, status text, expire_reason text, cancel_reason text,
  student_deadline timestamptz, student_fee int, discount_code text, move_month text,
  room_no text, is_air boolean, post_id bigint, kind text, dorm_name text, owner_id uuid, poster_name text, post_visible boolean)
language sql stable security definer set search_path = '' as $$
  select rq.id, rq.room_id, rq.created_at, rq.status, rq.expire_reason, rq.cancel_reason,
    rq.student_deadline, rq.student_fee, rq.discount_code, rq.move_month,
    ro.room_no, ro.is_air, po.id, po.kind, po.dorm_name, po.owner_id, po.poster_name,
    po.status = 'active' and not po.admin_hidden and po.status_confirmed_at > (select public.confirm_cutoff())
  from public.requests rq join public.rooms ro on ro.id = rq.room_id join public.posts po on po.id = ro.post_id
  where rq.student_id = (select auth.uid()) and (p_status is null or rq.status = p_status)
  order by rq.created_at desc, rq.id desc;
$$;
revoke execute on function public.my_bookings(text) from public, anon;
grant execute on function public.my_bookings(text) to authenticated;

-- [2] เปิดประกาศที่ปิดไปแล้วกลับมา (หน้าประกาศบอกเจ้าของว่าเปิดกลับได้ แต่ไม่เคยมีคำสั่งนี้)
--     บัญชีที่ถูกระงับทำไม่ได้: trigger posts_banned กันไว้แล้ว
create or replace function public.reopen_post(p_post_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare po public.posts;
begin
  if auth.uid() is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  select * into po from public.posts where id = p_post_id and owner_id = auth.uid() for update;
  if not found or po.status = 'active' then raise exception 'ไม่พบประกาศที่ปิดอยู่'; end if;
  if po.admin_hidden then raise exception 'ประกาศนี้ถูกทีมงานซ่อนไว้ ติดต่อทีมงานที่หน้า "ขอความช่วยเหลือ"'; end if;
  if not public.is_verified() then raise exception 'ต้องยืนยันตัวตนก่อนเปิดประกาศ'; end if;
  -- ประกาศที่บันทึกค้างตอนลง (หน้าเว็บปิดให้เอง) ยังไม่มีห้องหรือรูป: เติมให้ครบก่อน
  if not exists (select 1 from public.rooms where post_id = p_post_id) or not exists (select 1 from public.post_photos where post_id = p_post_id) then
    raise exception 'ประกาศนี้ยังไม่มีห้องหรือรูป กด "แก้ไข" เพิ่มให้ครบก่อนเปิดประกาศ';
  end if;
  update public.posts set status = 'active', hidden_at = null,
    status_confirmed_at = now(), confirm_warned_at = null, confirm_hidden_notified_at = null
  where id = p_post_id;
end $$;
revoke execute on function public.reopen_post(bigint) from public, anon;
grant execute on function public.reopen_post(bigint) to authenticated;
