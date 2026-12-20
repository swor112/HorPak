-- =====================================================================
-- รีวิวผู้ลงประกาศ (แทนรีวิวรายโพสต์) · คล้ายรีวิวไรเดอร์: รีวิวติดตัวบุคคล
--   * subject_id = คนที่ถูกรีวิว (เจ้าของหอ เจ้าของบ้าน หรือผู้ขายต่อสัญญา)
--   * รีวิวได้เฉพาะลูกค้าที่เคยจองและชำระค่าจองกับประกาศของคนนั้นผ่านเว็บ · 1 ลูกค้า รีวิว 1 คน 1 ครั้ง (แก้ได้)
--   * โพสต์ปิด/ถูกลบ รีวิวยังอยู่ (post_id / request_id เป็น null ได้) · post_label เก็บชื่อหอตอนรีวิวไว้แสดงที่มา
--   * หน้าโปรไฟล์สาธารณะ /u/[id] อ่านผ่าน public_profile() และ user_ratings
-- =====================================================================

-- 1) คอลัมน์ใหม่ + เติมข้อมูลเดิม
alter table public.reviews add column if not exists subject_id uuid references public.profiles (id) on delete cascade;
alter table public.reviews add column if not exists post_label text check (post_label is null or length(post_label) <= 120);
update public.reviews r set subject_id = p.owner_id, post_label = coalesce(r.post_label, p.dorm_name)
  from public.posts p where p.id = r.post_id and r.subject_id is null;
alter table public.reviews alter column subject_id set not null;
alter table public.reviews drop constraint if exists reviews_not_self;
alter table public.reviews add constraint reviews_not_self check (subject_id <> author_id);

-- 2) โพสต์หรือการจองถูกลบ รีวิวไม่หายตาม
alter table public.reviews alter column post_id drop not null;
alter table public.reviews alter column request_id drop not null;
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.reviews'::regclass and contype = 'f'
           and (pg_get_constraintdef(oid) like 'FOREIGN KEY (post_id)%' or pg_get_constraintdef(oid) like 'FOREIGN KEY (request_id)%')
  loop execute format('alter table public.reviews drop constraint %I', c); end loop;
end $$;
-- deferrable: ลบโพสต์ทีเดียวจะ set null ทั้ง post_id และ request_id (ผ่าน rooms → requests) ในคำสั่งเดียว ตรวจ FK ตอนจบธุรกรรม
alter table public.reviews add constraint reviews_post_id_fkey foreign key (post_id) references public.posts (id) on delete set null deferrable initially deferred;
alter table public.reviews add constraint reviews_request_id_fkey foreign key (request_id) references public.requests (id) on delete set null deferrable initially deferred;

-- 3) 1 ลูกค้า รีวิว 1 คน
drop index if exists public.reviews_one_per_post;
create unique index if not exists reviews_one_per_subject on public.reviews (subject_id, author_id);
create index if not exists reviews_subject_idx on public.reviews (subject_id, created_at desc);

-- คนที่ไม่ล็อกอินต้องเห็น subject_id และ post_label เพื่อแสดงรีวิวในหน้าโปรไฟล์
grant select (subject_id, post_label) on public.reviews to anon;

-- 4) เป็นลูกค้าของคนนี้หรือไม่ (เคยชำระค่าจองกับประกาศของเขา)
create or replace function public.can_review_user(p_subject uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and auth.uid() <> p_subject and exists (
    select 1 from public.requests rq join public.rooms ro on ro.id = rq.room_id join public.posts p on p.id = ro.post_id
    where p.owner_id = p_subject and rq.student_id = auth.uid() and rq.discount_code is not null);
$$;
revoke execute on function public.can_review_user(uuid) from public, anon;
grant execute on function public.can_review_user(uuid) to authenticated;

-- 5) เขียน / แก้รีวิวผู้ลงประกาศ
create or replace function public.submit_user_review(p_subject uuid, p_stars int, p_body text)
returns public.reviews language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); req_id bigint; pid bigint; dorm text; rv public.reviews;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้'; end if;
  if p_subject is null or not exists (select 1 from public.profiles where id = p_subject) then raise exception 'ไม่พบผู้ใช้'; end if;
  if p_subject = uid then raise exception 'รีวิวตัวเองไม่ได้'; end if;
  select rq.id, p.id, p.dorm_name into req_id, pid, dorm
  from public.requests rq join public.rooms ro on ro.id = rq.room_id join public.posts p on p.id = ro.post_id
  where p.owner_id = p_subject and rq.student_id = uid and rq.discount_code is not null
  order by rq.created_at desc limit 1;
  if req_id is null then raise exception 'รีวิวได้เฉพาะลูกค้าที่เคยจองและชำระค่าจองกับผู้ลงประกาศคนนี้ผ่านเว็บ'; end if;
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'ให้คะแนน 1–5 ดาว'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'เขียนรีวิวสั้นๆ ก่อนส่ง'; end if;
  if length(trim(p_body)) > 1000 then raise exception 'รีวิวยาวได้ไม่เกิน 1,000 ตัวอักษร'; end if;

  select * into rv from public.reviews where subject_id = p_subject and author_id = uid for update;
  if found then
    if coalesce(rv.updated_at, rv.created_at) > now() - interval '1 minute' then raise exception 'เพิ่งแก้ไปเมื่อกี้ ลองใหม่อีกสักครู่'; end if;
    update public.reviews set stars = p_stars, body = trim(p_body), updated_at = now(),
      post_id = pid, request_id = req_id, post_label = left(dorm, 120)
    where id = rv.id returning * into rv;
  else
    insert into public.reviews (subject_id, post_id, request_id, post_label, author_id, author_label, stars, body)
    values (p_subject, pid, req_id, left(dorm, 120), uid, 'ลูกค้าที่จองผ่านเว็บ', p_stars, trim(p_body)) returning * into rv;
  end if;
  return rv;
end $$;
revoke execute on function public.submit_user_review(uuid, int, text) from public, anon;
grant execute on function public.submit_user_review(uuid, int, text) to authenticated;

-- ฟังก์ชันเดิม (รีวิวจากหน้าโพสต์) → รีวิวเจ้าของโพสต์นั้นแทน
create or replace function public.submit_review(p_post_id bigint, p_stars int, p_body text)
returns public.reviews language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select owner_id into owner from public.posts where id = p_post_id;
  if owner is null then raise exception 'ไม่พบประกาศ'; end if;
  return public.submit_user_review(owner, p_stars, p_body);
end $$;
revoke execute on function public.submit_review(bigint, int, text) from public, anon;
grant execute on function public.submit_review(bigint, int, text) to authenticated;
drop function if exists public.is_post_customer(bigint);

-- 6) ตอบกลับรีวิว: เฉพาะคนที่ถูกรีวิว
create or replace function public.reply_review(p_review_id bigint, p_body text)
returns public.reviews language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rv public.reviews; txt text := nullif(trim(coalesce(p_body, '')), ''); lnk text;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้'; end if;
  select * into rv from public.reviews where id = p_review_id for update;
  if not found then raise exception 'ไม่พบรีวิว'; end if;
  if rv.subject_id is distinct from uid then raise exception 'ตอบรีวิวได้เฉพาะคนที่ถูกรีวิว'; end if;
  if rv.hidden then raise exception 'รีวิวนี้ถูกทีมงานซ่อนแล้ว ตอบไม่ได้'; end if;
  if length(txt) > 1000 then raise exception 'คำตอบยาวได้ไม่เกิน 1,000 ตัวอักษร'; end if;
  if rv.owner_reply_at > now() - interval '1 minute' then raise exception 'เพิ่งแก้ไปเมื่อกี้ ลองใหม่อีกสักครู่'; end if;

  update public.reviews set owner_reply = txt, owner_reply_at = case when txt is null then null else now() end
  where id = rv.id returning * into rv;
  lnk := '/u/' || rv.subject_id || '#rv' || rv.id;
  if txt is not null and not exists (select 1 from public.notifications n where n.user_id = rv.author_id and n.link = lnk) then
    perform public.notify(rv.author_id, 'system', 'ผู้ลงประกาศตอบรีวิวของคุณ', coalesce(rv.post_label, ''), lnk);
  end if;
  return rv;
end $$;
revoke execute on function public.reply_review(bigint, text) from public, anon;
grant execute on function public.reply_review(bigint, text) to authenticated;

-- 7) มีรีวิวใหม่ → แจ้งคนที่ถูกรีวิว
create or replace function public.notify_new_review()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(new.subject_id, 'system', 'มีรีวิวใหม่ ' || new.stars || ' ดาว · ตอบกลับได้',
    coalesce(new.post_label, ''), '/u/' || new.subject_id || '#rv' || new.id);
  return new;
end $$;
revoke execute on function public.notify_new_review() from public, anon, authenticated;

-- 8) คะแนนรวมของแต่ละคน (เฉพาะรีวิวที่ไม่ถูกซ่อน) · ใช้ทำดาวบนการ์ดประกาศและหน้าโปรไฟล์
create or replace view public.user_ratings with (security_invoker = true) as
  select subject_id as user_id, round(avg(stars)::numeric, 1) as avg, count(*)::int as count
  from public.reviews where not hidden group by subject_id;
grant select on public.user_ratings to anon, authenticated;

-- 9) ข้อมูลสาธารณะของผู้ลงประกาศ (หน้า /u/[id]) · ไม่ใช่ผู้ลงประกาศและไม่เคยถูกรีวิว = null (ไม่เปิดโปรไฟล์ผู้หาห้อง)
create or replace function public.public_profile(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.posts where owner_id = p_user)
               or exists (select 1 from public.reviews where subject_id = p_user and not hidden)
    then jsonb_build_object(
      'id', pr.id,
      'name', coalesce((select poster_name from public.posts where owner_id = p_user order by created_at desc limit 1), 'ผู้ลงประกาศ'),
      'verified', pr.verify_status = 'approved',
      'since', pr.created_at,
      'active_posts', (select count(*) from public.posts where owner_id = p_user and status = 'active' and not admin_hidden))
    end
  from public.profiles pr where pr.id = p_user;
$$;
revoke execute on function public.public_profile(uuid) from public;
grant execute on function public.public_profile(uuid) to anon, authenticated;
