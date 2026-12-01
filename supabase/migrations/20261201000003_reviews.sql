-- =====================================================================
-- รีวิวหอ / โพสต์: 1–5 ดาว + ข้อความ
-- เขียนได้เฉพาะ "ลูกค้า" = คนที่เคยจองห้องในโพสต์นั้นและชำระค่าจองสำเร็จแล้ว (มีรหัสการจอง)
-- บัญชีที่ไม่เคยทำธุรกรรมกับโพสต์นั้น เขียนรีวิวไม่ได้ (บังคับที่ฐานข้อมูล)
-- 1 คน รีวิวได้ 1 ครั้งต่อโพสต์ · แก้ไขรีวิวของตัวเองได้ · ข้อความห้ามมีเบอร์/LINE (trigger เดิม)
-- =====================================================================
alter table public.reviews add column if not exists updated_at timestamptz;
create unique index if not exists reviews_one_per_post on public.reviews (post_id, author_id);

-- เป็นลูกค้าของโพสต์นี้หรือไม่ (เคยชำระค่าจองสำเร็จ)
create or replace function public.is_post_customer(p_post_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.requests rq join public.rooms ro on ro.id = rq.room_id
                 where ro.post_id = p_post_id and rq.student_id = auth.uid() and rq.discount_code is not null);
$$;
revoke execute on function public.is_post_customer(bigint) from public, anon;
grant execute on function public.is_post_customer(bigint) to authenticated;

-- เขียน / แก้รีวิว
create or replace function public.submit_review(p_post_id bigint, p_stars int, p_body text)
returns public.reviews language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); req_id bigint; rv public.reviews; owner uuid;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้'; end if;
  select owner_id into owner from public.posts where id = p_post_id;
  if not found then raise exception 'ไม่พบประกาศ'; end if;
  if owner = uid then raise exception 'รีวิวประกาศของตัวเองไม่ได้'; end if;
  select rq.id into req_id from public.requests rq join public.rooms ro on ro.id = rq.room_id
  where ro.post_id = p_post_id and rq.student_id = uid and rq.discount_code is not null
  order by rq.created_at desc limit 1;
  if req_id is null then raise exception 'รีวิวได้เฉพาะลูกค้าที่เคยจองและชำระค่าจองห้องในประกาศนี้ผ่านเว็บ'; end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'ให้คะแนน 1–5 ดาว'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'เขียนรีวิวสั้นๆ ก่อนส่ง'; end if;
  if length(trim(p_body)) > 1000 then raise exception 'รีวิวยาวได้ไม่เกิน 1,000 ตัวอักษร'; end if;

  select * into rv from public.reviews where post_id = p_post_id and author_id = uid for update;
  if found then
    if rv.updated_at > now() - interval '1 minute' then raise exception 'เพิ่งแก้ไปเมื่อกี้ ลองใหม่อีกสักครู่'; end if;
    update public.reviews set stars = p_stars, body = trim(p_body), updated_at = now() where id = rv.id returning * into rv;
  else
    insert into public.reviews (post_id, request_id, author_id, author_label, stars, body)
    values (p_post_id, req_id, uid, 'ลูกค้าที่จองผ่านเว็บ', p_stars, trim(p_body)) returning * into rv;
  end if;
  return rv;
end $$;
revoke execute on function public.submit_review(bigint, int, text) from public, anon;
grant execute on function public.submit_review(bigint, int, text) to authenticated;

-- ฟังก์ชันรีวิวแบบเก่า (ผูกกับคำขอที่ยัง open เท่านั้น) แทนด้วย submit_review
drop function if exists public.add_review(bigint, int, text);
