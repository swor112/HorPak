-- =====================================================================
-- 1) รีวิวไม่ระบุตัวคนเขียน: ผู้ใช้ที่ล็อกอินอ่าน reviews.author_id / request_id ไม่ได้
--    (เดิมผู้ลงประกาศเอา request_id ไปเทียบกับ requests ของห้องตัวเอง แล้วรู้ชื่อเล่นคนรีวิวได้)
--    * สิทธิ์อ่านรายคอลัมน์เท่ากับ anon · select * จากตาราง reviews ใช้ไม่ได้อีก
--    * "รีวิวของฉัน" อ่านผ่าน my_review() · reply_review() ไม่ส่งสองคอลัมน์นี้กลับให้ผู้ลงประกาศ
-- 2) admin_* 5 ตัวที่สร้างหลัง 20261219000003 ยังไม่บันทึก admin_denied → ใส่ให้ครบ
-- =====================================================================

revoke select on public.reviews from authenticated;
grant select (id, post_id, subject_id, post_label, author_label, stars, body, hidden, created_at, updated_at, owner_reply, owner_reply_at)
  on public.reviews to authenticated;

-- รีวิวที่ฉันเขียนให้คนนี้ (null = ยังไม่เคยเขียน) · คอลัมน์ตรงกับ REVIEW_COLS ใน lib/public-cache.ts
create or replace function public.my_review(p_subject uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'author_label', r.author_label, 'stars', r.stars, 'body', r.body, 'hidden', r.hidden,
    'post_label', r.post_label, 'created_at', r.created_at, 'updated_at', r.updated_at,
    'owner_reply', r.owner_reply, 'owner_reply_at', r.owner_reply_at)
  from public.reviews r where r.subject_id = p_subject and r.author_id = auth.uid();
$$;
revoke execute on function public.my_review(uuid) from public, anon;
grant execute on function public.my_review(uuid) to authenticated;

-- แก้จากฟังก์ชันที่ใช้อยู่จริง · หาจุดแก้ไม่เจอให้ migration ล้ม ไม่ผ่านไปเงียบๆ
do $$
declare d text; f record;
  pat constant text := 'if not public.is_admin() then raise exception';
begin
  d := pg_get_functiondef('public.reply_review(bigint,text)'::regprocedure);
  if position('rv.author_id := null' in d) = 0 then
    if (length(d) - length(replace(d, 'return rv;', ''))) <> length('return rv;') then
      raise exception 'migration: reply_review ต้องมี return rv; หนึ่งจุด';
    end if;
    execute replace(d, 'return rv;', 'rv.author_id := null; rv.request_id := null;  -- ผู้ลงประกาศต้องไม่รู้ว่าใครรีวิว
  return rv;');
  end if;

  for f in select p.oid, p.proname, p.prosrc from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%' and p.proname <> 'admin_file_logged'
             and position('log_security(''admin_denied''' in p.prosrc) = 0 loop
    if position(pat in f.prosrc) = 0 then raise exception 'migration: % ไม่มีบรรทัดตรวจแอดมินแบบมาตรฐาน', f.proname; end if;
    execute replace(pg_get_functiondef(f.oid), pat,
      format('if not public.is_admin() then perform public.log_security(''admin_denied'', jsonb_build_object(''fn'', %L)); raise exception', f.proname));
  end loop;
end $$;
