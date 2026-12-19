-- =====================================================================
-- ซ่อนเบอร์/LINE ทันทีเมื่อการจองถูกยกเลิก
--
-- ช่องโหว่เดิม: การจองที่ชำระแล้วถูกยกเลิก (เจ้าของกด "ว่าง" / "เต็ม แบบผู้จองไม่ได้ห้อง" /
-- แอดมินคืนเงิน) → สถานะเป็น expired + ระบบคืนค่าจองเต็มจำนวน แต่ทั้งสองฝ่ายยังเรียกดู
-- เบอร์/LINE ของกันได้ → ได้ข้อมูลติดต่อไปคุยกันนอกเว็บโดยเว็บไม่ได้ค่าจอง
--
-- กติกาใหม่: ผู้จองและเจ้าของโพสต์เห็นข้อมูลติดต่อเฉพาะการจองที่ยังสำเร็จอยู่ (status = open)
-- · การจองที่สำเร็จจะอยู่ในสถานะ open ตลอด (ห้องติดจอง → เต็ม) จึงไม่กระทบผู้เช่าจริง
-- · แอดมินยังเปิดดูการจองที่ยกเลิกแล้วได้ (ใช้ตรวจข้อพิพาท/คืนเงิน)
-- =====================================================================

create or replace function public.get_request_contact(p_id bigint)
returns table (name text, phone text, line_id text, discount_code text)
language plpgsql stable security definer set search_path = '' as $$
declare req public.requests; p public.posts; adm boolean := public.is_admin();
begin
  select * into req from public.requests where id = p_id;
  if not found or req.discount_code is null
     or not (req.status = 'open' or (adm and req.status = 'expired')) then
    raise exception 'ยังไม่สามารถดูข้อมูลติดต่อได้';
  end if;
  select po.* into p from public.rooms ro join public.posts po on po.id = ro.post_id where ro.id = req.room_id;
  if auth.uid() = req.student_id and req.status = 'open' then
    return query select p.poster_name, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = p.owner_id;
  elsif (auth.uid() = p.owner_id and req.status = 'open') or adm then
    return query select req.nickname, pr.phone, pr.line_id, req.discount_code from public.profiles pr where pr.id = req.student_id;
  else
    raise exception 'ไม่มีสิทธิ์';
  end if;
end $$;
revoke execute on function public.get_request_contact(bigint) from public, anon;
grant execute on function public.get_request_contact(bigint) to authenticated;
