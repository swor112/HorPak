-- =====================================================================
-- กันสแปมโฆษณาการพนัน / เว็บภายนอก
--   * คำต้องห้ามเก็บในตาราง blocked_terms ให้แอดมินเพิ่ม/ปิดได้เองโดยไม่ต้องออก migration
--   * ผู้ใช้ทั่วไปอ่านรายการคำไม่ได้ (กันคนหาคำเลี่ยง)
--   * spam_violation() อ่านตาราง จึงเป็น stable แยกจาก contact_violation() ที่ต้อง immutable
--   * ตัวตรวจทุกช่อง (guard_contact) เรียกทั้งสองตัว · ไม่บันทึกข้อความที่โดนบล็อก (PDPA)
-- =====================================================================

create table if not exists public.blocked_terms (
  id bigint generated always as identity primary key,
  -- ตัวพิมพ์เล็ก a-z, ตัวเลข, อักษรไทย, เว้นวรรคเดียว เท่านั้น (ใช้ประกอบ regex ได้ปลอดภัย ไม่ต้อง escape)
  term text not null unique check (term ~ '^[a-z0-9ก-๛]+( [a-z0-9ก-๛]+)*$' and length(term) between 3 and 60),
  kind text not null default 'gambling' check (kind in ('gambling', 'spam', 'other')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.blocked_terms enable row level security;

-- แอดมินพิมพ์ตัวใหญ่/เว้นวรรคเกินมาได้ ระบบจัดรูปให้ก่อนบันทึก
create or replace function public.blocked_terms_normalize()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.term := btrim(regexp_replace(public.text_fold(new.term), '\s+', ' ', 'g'));
  return new;
end $$;
revoke execute on function public.blocked_terms_normalize() from public, anon, authenticated;
drop trigger if exists blocked_terms_normalize on public.blocked_terms;
create trigger blocked_terms_normalize before insert or update of term on public.blocked_terms
  for each row execute function public.blocked_terms_normalize();

drop policy if exists "blocked_terms: admin read" on public.blocked_terms;
drop policy if exists "blocked_terms: admin insert" on public.blocked_terms;
drop policy if exists "blocked_terms: admin update" on public.blocked_terms;
drop policy if exists "blocked_terms: admin delete" on public.blocked_terms;
create policy "blocked_terms: admin read" on public.blocked_terms for select to authenticated
  using ((select public.is_admin()));
create policy "blocked_terms: admin insert" on public.blocked_terms for insert to authenticated
  with check ((select public.is_admin()));
create policy "blocked_terms: admin update" on public.blocked_terms for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "blocked_terms: admin delete" on public.blocked_terms for delete to authenticated
  using ((select public.is_admin()));
-- revoke ทั้งหมดก่อน (Supabase ให้ ALL ผ่าน default privileges รวม TRUNCATE ที่ RLS ไม่คุม) แล้วให้เฉพาะคำสั่งที่ policy คุม
revoke all on public.blocked_terms from public, anon, authenticated;
grant select, insert, update, delete on public.blocked_terms to authenticated;

-- คำเริ่มต้น: เฉพาะคำที่ไม่กำกวมในประกาศหอ
--   ไม่ใส่ "หวย" "ฝาก" "โบนัส" "แทง" เดี่ยวๆ และไม่ใส่ "slot" เดี่ยว (ที่จอดรถ 20 slot / time slot)
--   แอดมินปิดคำที่จับผิดได้ทันทีด้วย active = false
insert into public.blocked_terms (term, kind) values
  ('ufabet', 'gambling'), ('ufa88', 'gambling'), ('ufa365', 'gambling'), ('ufa168', 'gambling'),
  ('บาคาร่า', 'gambling'), ('บาคารา', 'gambling'), ('baccarat', 'gambling'),
  ('สล็อต', 'gambling'), ('สล๊อต', 'gambling'), ('สล็อท', 'gambling'),
  -- ไม่ใส่ "slot online": เทียบแบบยอมตัวคั่นแล้วจะจับ "time slot online booking"
  ('pgslot', 'gambling'), ('pg slot', 'gambling'), ('slotxo', 'gambling'), ('superslot', 'gambling'),
  ('joker123', 'gambling'), ('x99slot', 'gambling'), ('sbobet', 'gambling'), ('betflix', 'gambling'), ('lsm99', 'gambling'),
  -- "เว็บตรง" / "ฝากถอน" เดี่ยวๆ จับผิดได้ในประกาศหอ ("จองผ่านเว็บตรงนี้", "ใกล้ตู้ฝากถอน") จึงใช้วลีที่เจาะจง
  ('เว็บตรงไม่ผ่านเอเย่นต์', 'gambling'), ('เว็บตรงไม่ผ่านเอเย่น', 'gambling'), ('เว็บตรง100', 'gambling'), ('สล็อตเว็บตรง', 'gambling'),
  ('ฝากถอนออโต้', 'gambling'), ('ฝากถอนauto', 'gambling'), ('ฝากถอนไม่มีขั้นต่ำ', 'gambling'),
  -- "เครดิตฟรี" เดี่ยวๆ จับผิด "บัตรเครดิต ฟรีค่าธรรมเนียม" / "รับบัตรเครดิต ฟรี Wi-Fi" จึงใช้วลีที่เจาะจง
  ('แจกเครดิตฟรี', 'gambling'), ('รับเครดิตฟรี', 'gambling'), ('เครดิตฟรี50', 'gambling'), ('เครดิตฟรี100', 'gambling'),
  ('แทงบอล', 'gambling'), ('แทงหวย', 'gambling'), ('หวยออนไลน์', 'gambling'), ('พนันออนไลน์', 'gambling'),
  ('คาสิโน', 'gambling'), ('casino', 'gambling'), ('เว็บพนัน', 'gambling'), ('ไฮโลออนไลน์', 'gambling'),
  ('รูเล็ต', 'gambling'), ('roulette', 'gambling')
on conflict (term) do nothing;

-- ---------------------------------------------------------------------
-- ตรวจคำต้องห้าม: คืนเหตุผล (ไทย) หรือ null
--   * รูปมาตรฐานเดียวกับ contact_violation (text_fold: NFKC, เว้นวรรคพิเศษ, อักษรหน้าเหมือน)
--   * leetspeak แปลงทั้งข้อความและคำในรายการแบบเดียวกัน 0→o 3→e 4→a 1→i 5→s @→a $→s
--     (คำที่มีเลขจริงอย่าง ufa88 / joker123 ก็ถูกแปลงเหมือนกันทั้งสองฝั่ง จึงยังตรงกัน)
--   * ยอมตัวคั่นอะไรก็ได้ที่ไม่ใช่ a-z/0-9/อักษรไทย ระหว่างทุกตัวอักษรของคำในรายการเท่านั้น
--     (ufa bet, UFA-BET, ส,ล็,อ,ต, บา'คา'ร่า, ส🎰ล็อต) ไม่ตัดเว้นวรรคทั้งประโยค จึงไม่จับ "this lot"
--   * คำอังกฤษ ≥ 5 ตัว (ชื่อแบรนด์) จับแม้อยู่กลางคำ (168ufabet, myufabet)
--     คำอังกฤษสั้นกว่านั้น (ที่แอดมินเพิ่ม) ต้องขึ้นต้นคำ กันจับคำอื่นที่มีตัวอักษรชุดนั้นอยู่ข้างใน
--   * "สล็อตจอดรถ" / "slot ที่จอด" = ช่องจอดรถ ไม่ใช่การพนัน
--   รวมทุกคำเป็น regex เดียว: Postgres แคช regex ที่คอมไพล์แล้วได้จำกัด ถ้าแยกทีละคำจะคอมไพล์ใหม่ทุกครั้ง
-- ---------------------------------------------------------------------
create or replace function public.spam_violation(p text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare n text; pat text;
  sep constant text := '[^a-z0-9ก-๛]*';
begin
  if p is null or btrim(p) = '' then return null; end if;
  n := public.text_fold(left(p, 5000));
  n := regexp_replace(n, '(สล็อต|สล๊อต|สล็อท|slot)[^a-z0-9ก-๛]*(ที่)?จอด', 'ช่องจอด', 'g');
  n := translate(n, '03451@$', 'oeasias');

  select string_agg('(?:' || case when t !~ '[ก-๛]' and length(t) < 5 then '(?:^|[^a-z0-9])' else '' end
                    || array_to_string(regexp_split_to_array(t, ''), sep) || ')', '|')
    into pat
  from (select translate(replace(b.term, ' ', ''), '03451@$', 'oeasias') t from public.blocked_terms b where b.active) x;

  if pat is not null and n ~ pat then
    return 'ห้ามโฆษณาการพนันหรือเว็บภายนอก';
  end if;
  return null;
end $$;
-- หน้าเว็บเรียกตรวจล่วงหน้าได้เหมือน contact_violation · ฐานข้อมูลตรวจซ้ำตอนบันทึกเสมอ
revoke execute on function public.spam_violation(text) from public, anon;
grant execute on function public.spam_violation(text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- ตัวตรวจทุกข้อความที่คนอื่นจะเห็น (ต่อจาก 20261210000006: ป้ายชื่อช่องเดิมทั้งหมด + ตรวจสแปม)
--   ข้อมูลติดต่อ → hint 'contact_info' (เหมือนเดิม) · สแปมพนัน/เว็บภายนอก → hint 'spam'
--   ตอน update ตรวจเฉพาะช่องที่ค่าเปลี่ยน
-- ---------------------------------------------------------------------
create or replace function public.guard_contact()
returns trigger language plpgsql set search_path = '' as $$
declare r text; f text; v text;
  labels jsonb := '{"dorm_name":"ชื่อหอ","distance_text":"ระยะทาง","perk":"ของแถม","description":"รายละเอียดหอ","room_no":"เลขห้อง","nickname":"ชื่อเล่น","move_month":"เดือนที่ย้ายเข้า","budget":"งบประมาณ","body":"รีวิว","zone":"โซน","owner_reply":"คำตอบรีวิว"}';
begin
  foreach f in array tg_argv loop
    v := to_jsonb(new) ->> f;
    -- แก้แถวโดยไม่แตะช่องนี้ (เช่น แอดมินซ่อนรีวิว/ประกาศ, ระบบเปลี่ยนสถานะการจอง) ไม่ต้องตรวจซ้ำ
    -- ไม่งั้นข้อความเก่าที่เข้าข่ายกติกาใหม่จะทำให้แอดมินซ่อนไม่ได้ และขั้นตอนจองค้าง
    if tg_op = 'UPDATE' and v is not distinct from (to_jsonb(old) ->> f) then continue; end if;
    r := public.contact_violation(v);
    if r is not null then
      raise exception 'ช่อง "%": % · ติดต่อกันได้ผ่านเว็บหลังชำระค่าบริการเท่านั้น', coalesce(labels ->> f, f), r
        using errcode = 'P0001', hint = 'contact_info';
    end if;
    r := public.spam_violation(v);
    if r is not null then
      raise exception 'ช่อง "%": %', coalesce(labels ->> f, f), r
        using errcode = 'P0001', hint = 'spam';
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.guard_contact() from public, anon, authenticated;
