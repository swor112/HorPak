-- =====================================================================
-- ตรวจความปลอดภัย 2026-12-19 (ส่วนที่ 1/3): สิทธิ์ระดับตาราง
--
-- ปัญหา: Supabase ให้ anon / authenticated ได้สิทธิ์ ALL บนทุกตารางใน public โดยอัตโนมัติ
--   RLS คุม SELECT/INSERT/UPDATE/DELETE ได้ แต่ TRUNCATE ข้าม RLS ทั้งหมด
--   (ตอนนี้ PostgREST ยังไม่เปิดให้สั่ง TRUNCATE ได้ แต่ถ้าวันหนึ่งมีช่องทางรัน SQL ในนาม role นี้
--   ตารางทั้งตารางหายได้ในคำสั่งเดียว) · REFERENCES/TRIGGER ไม่มีที่ใช้
-- แก้:
--   1. ถอน TRUNCATE, REFERENCES, TRIGGER จาก anon และ authenticated ทุกตาราง
--   2. ถอน INSERT/UPDATE/DELETE จาก anon ทุกตารางที่ไม่มี policy ให้ anon เขียน (ตอนนี้ = ทุกตาราง)
--   (authenticated คง INSERT/UPDATE/DELETE ไว้ให้ RLS คุมตามเดิม: เทสต์เดิมหลายข้อยืนยันว่าเขียนตรงได้ 0 แถว
--    ถ้าถอนจะเปลี่ยนเป็น error 42501 ซึ่งปลอดภัยเท่ากันแต่เปลี่ยนพฤติกรรมที่ client เห็น)
--   3. ตารางใหม่ในอนาคตไม่ได้สิทธิ์พวกนี้ไปด้วย (alter default privileges)
--   4. ลบ submit_verification แบบ 7 อาร์กิวเมนต์ (ไม่มีรูปหน้าบัตร) ที่ยังเรียกได้ หน้าเว็บใช้แบบ 8 อาร์กิวเมนต์แล้ว
--   5. anon อ่าน reviews ได้เฉพาะคอลัมน์ที่หน้าเว็บแสดง (ไม่เห็น author_id / request_id)
--   6. notifications.link ห้ามอักขระควบคุม/backslash (กันลิงก์ "/<tab>/evil.com" ที่เบราว์เซอร์แปลงเป็น "//evil.com")
-- ฟังก์ชัน security definer รันในนาม postgres จึงไม่โดนผลกระทบ
-- รันซ้ำได้ (revoke ซ้ำไม่ error · drop function if exists)
-- =====================================================================

do $$
declare t record; c text;
begin
  for t in select cl.relname from pg_class cl
           where cl.relnamespace = 'public'::regnamespace and cl.relkind in ('r', 'p') loop
    execute format('revoke truncate, references, trigger on table public.%I from anon, authenticated', t.relname);
    foreach c in array array['INSERT', 'UPDATE', 'DELETE'] loop
      if not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.relname
                     and p.cmd in (c, 'ALL') and p.roles && array['anon', 'public']::name[]) then
        execute format('revoke %s on table public.%I from anon', c, t.relname);
      end if;
    end loop;
  end loop;
end $$;

-- anon ไม่ได้สร้างแถวใดๆ จึงไม่ต้องใช้ sequence
revoke all on all sequences in schema public from anon;

-- ตาราง/sequence ที่ postgres สร้างในอนาคต (migration ทั้งหมดรันในนาม postgres)
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
alter default privileges in schema public revoke insert, update, delete on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- ---------------------------------------------------------------------
-- submit_verification แบบเก่า (7 อาร์กิวเมนต์ ไม่มี p_card_path) ข้ามการแนบรูปหน้าบัตรได้
-- หน้าเว็บ (app/(site)/verify/page.tsx) ส่ง p_card_path เสมอ จึงเรียกแบบ 8 อาร์กิวเมนต์อย่างเดียว
-- ---------------------------------------------------------------------
drop function if exists public.submit_verification(text, text, text, text, text, text, text);

-- ---------------------------------------------------------------------
-- reviews: คนที่ไม่ล็อกอินอ่านได้เฉพาะคอลัมน์ที่แสดงบนเว็บ
-- author_id / request_id ใช้โยงว่ารีวิวหลายอันมาจากคนเดียวกัน ไม่ต้องเปิดให้สาธารณะ
-- (ผู้ใช้ที่ล็อกอินยังต้องใช้ author_id หา "รีวิวของฉัน" ใน app/(site)/p/[id]/page.tsx จึงคงไว้)
-- ---------------------------------------------------------------------
revoke select on public.reviews from anon;
grant select (id, post_id, author_label, stars, body, hidden, created_at, updated_at, owner_reply, owner_reply_at)
  on public.reviews to anon;

-- ---------------------------------------------------------------------
-- notifications.link: กฎเดิม (^/[^/\\]) ไม่กันอักขระควบคุม
-- เบราว์เซอร์ตัด tab/newline ออกจาก URL ทำให้ "/<tab>/evil.com" กลายเป็น "//evil.com" (ลิงก์ออกนอกเว็บ)
-- กฎใหม่: ห้ามมีอักขระควบคุม (0x00–0x1F, 0x7F) และ backslash ที่ตำแหน่งใดก็ได้ (กฎเดิมยังคุมตัวอักษรตัวแรกอยู่)
-- เพิ่มแบบ NOT VALID ก่อน แล้ว validate เฉพาะเมื่อแถวเดิมผ่านทั้งหมด (ไม่ให้ migration ล้มเพราะข้อมูลเก่า)
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_link_safe;
alter table public.notifications add constraint notifications_link_safe
  check (link is null or link !~ '[[:cntrl:]\\]') not valid;
do $$
declare bad int;
begin
  select count(*) into bad from public.notifications where link is not null and link ~ '[[:cntrl:]\\]';
  if bad = 0 then
    alter table public.notifications validate constraint notifications_link_safe;
  else
    raise notice 'notifications_link_safe: มีแถวเดิม % แถวที่ลิงก์มีอักขระต้องห้าม ยังไม่ validate (แถวใหม่ถูกบังคับแล้ว)', bad;
  end if;
end $$;
