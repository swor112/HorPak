-- =====================================================================
-- ระบบตรวจจับข้อมูลติดต่อในข้อความ (กันแอบใส่เบอร์/LINE/ลิงก์ เพื่อเลี่ยงค่าบริการ)
-- ทำงานที่ฐานข้อมูล จึงหลบด้วยการยิง API ตรงไม่ได้
-- คืนค่าเหตุผล (ภาษาไทย) ถ้าเจอ · คืน null ถ้าข้อความปลอดภัย
-- =====================================================================
create or replace function public.contact_violation(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare t text; lo text; d text; i int;
begin
  if p is null or btrim(p) = '' then return null; end if;

  -- 1) ล้างอักขระล่องหน, variation selector, keycap (0️⃣) และแปลงตัวเลขไทย/ตัวเลขเต็มความกว้าง
  t := regexp_replace(p, '[​-‏⁠﻿️⃣­]', '', 'g');
  t := translate(t, '๐๑๒๓๔๕๖๗๘๙０１２３４５６７８９', '01234567890123456789');
  lo := lower(t);

  -- 2) ลิงก์ / เว็บไซต์ / อีเมล / ไอดี @
  if lo ~ '(https?://|www\.)' or lo ~ '[a-z0-9-]+\.(com|net|org|me|co|io|ly|link|th|app|page|site|xyz|gl|to|cc|in|info|biz|shop|online)([^a-z0-9]|$)' then
    return 'ห้ามใส่ลิงก์หรือชื่อเว็บไซต์';
  end if;
  if lo ~ '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then return 'ห้ามใส่อีเมล'; end if;
  if lo ~ '(^|[^a-z0-9._])@\s?[a-z0-9._-]{3,}' then return 'ห้ามใส่ไอดีที่ขึ้นต้นด้วย @ (LINE/โซเชียล)'; end if;

  -- 3) LINE และโซเชียลมีเดีย (ตัดคำว่า ออนไลน์/online/deadline ออกก่อนกันจับผิด)
  if replace(lo, 'ออนไลน', '') ~ '(ไลน์|ไลน|ลายน์|ไล์น)'
     or lo ~ '(^|[^a-z])(line|lineid|id\s*line|line\s*id)([^a-z]|$)' then
    return 'ห้ามใส่ LINE ID หรือชวนติดต่อทาง LINE';
  end if;
  if lo ~ '(facebook|เฟสบุ|เฟซบุ|เฟสบุ๊|instagram|อินสตา|ไอจี|tiktok|ติ๊กต๊อก|ติ๊กต็อก|telegram|whatsapp|wechat|messenger|อินบ็อก|อินบ๊อก|ทักแชท|ทักแชต|ทักมา|ทักได้|ทักเลย|แอดมา|แอดได้)'
     or lo ~ '(^|[^a-z])(fb|ig|dm|inbox|ib)([^a-z]|$)' then
    return 'ห้ามใส่ช่องทางโซเชียลมีเดีย';
  end if;

  -- 4) คำชวนโทร
  if lo ~ '(เบอร์\s*(โทร|ติดต่อ|มือถือ|ส่วนตัว)|โทร\s*(หา|มา|สอบถาม|ติดต่อ|ได้|เลย)|โทร\s*[.:]|(^|[^a-z])(tel|call|phone|mobile|contact)([^a-z]|$))' then
    return 'ห้ามใส่เบอร์โทรหรือชวนให้โทรติดต่อนอกเว็บ';
  end if;

  -- 5) เบอร์โทรที่ซ่อนรูป: แปลงคำอ่านตัวเลข → ตัวเลข, ตัวอักษรหน้าตาเหมือนเลข → เลข, แล้วเชื่อมตัวเลขที่คั่นด้วยเว้นวรรค/ขีด/จุด
  d := lo;
  d := replace(d, 'ศูนย์', '0'); d := replace(d, 'หนึ่ง', '1'); d := replace(d, 'สอง', '2'); d := replace(d, 'สาม', '3');
  d := replace(d, 'สี่', '4'); d := replace(d, 'ห้า', '5'); d := replace(d, 'หก', '6'); d := replace(d, 'เจ็ด', '7');
  d := replace(d, 'แปด', '8'); d := replace(d, 'เก้า', '9');
  d := regexp_replace(d, '\mzero\M', '0', 'g'); d := regexp_replace(d, '\mone\M', '1', 'g'); d := regexp_replace(d, '\mtwo\M', '2', 'g');
  d := regexp_replace(d, '\mthree\M', '3', 'g'); d := regexp_replace(d, '\mfour\M', '4', 'g'); d := regexp_replace(d, '\mfive\M', '5', 'g');
  d := regexp_replace(d, '\msix\M', '6', 'g'); d := regexp_replace(d, '\mseven\M', '7', 'g'); d := regexp_replace(d, '\meight\M', '8', 'g');
  d := regexp_replace(d, '\mnine\M', '9', 'g');
  d := translate(d, 'olis', '0115');
  for i in 1..3 loop
    d := regexp_replace(d, '([0-9])[[:space:]\-._/\\()*|+~#=]{1,3}([0-9])', '\1\2', 'g');
  end loop;
  -- เบอร์ไทย: ชุดตัวเลขที่ขึ้นต้น 0 หรือ 66 ยาว 9 หลักขึ้นไป หรือมีเลขมือถือ 0[689]xxxxxxxx อยู่ข้างใน
  if d ~ '(^|[^0-9])(0|66)[0-9]{8,}' or d ~ '0[689][0-9]{8}' then
    return 'ห้ามใส่เบอร์โทรศัพท์ (รวมถึงเขียนเว้นวรรค ตัวเลขไทย หรือสะกดเป็นคำ)';
  end if;

  return null;
end $$;

-- ---------------------------------------------------------------------
-- ช่องใหม่: รายละเอียดหอ (2,500 ตัว), สิ่งอำนวยความสะดวก, ประเภทหอ (ชาย/หญิง/รวม)
-- ---------------------------------------------------------------------
alter table public.posts add column if not exists description text;
alter table public.posts add column if not exists amenities text[] not null default '{}';
alter table public.posts add column if not exists gender text not null default 'mixed';
alter table public.posts add constraint posts_description_len check (coalesce(length(description), 0) <= 2500);
alter table public.posts add constraint posts_gender_ok check (gender in ('mixed', 'female', 'male'));
alter table public.posts add constraint posts_amenities_ok check (
  amenities <@ array['wifi', 'car_park', 'moto_park', 'laundry', 'cctv', 'keycard', 'water_heater', 'furniture', 'fridge', 'pets', 'no_curfew']::text[]
  and cardinality(amenities) <= 11);
create index if not exists posts_amenities_idx on public.posts using gin (amenities);

-- ลิงก์แผนที่ต้องเป็น Google Maps เท่านั้น (กันใส่ลิงก์ LINE/Facebook แทนแผนที่)
alter table public.posts drop constraint if exists posts_map_url_check;
alter table public.posts add constraint posts_map_url_google check (
  map_url is null or map_url ~* '^https://(maps\.app\.goo\.gl|goo\.gl/maps|(www\.)?google\.(com|co\.th)/maps|maps\.google\.(com|co\.th))(/|\?|$)');

-- ---------------------------------------------------------------------
-- ตัวตรวจทุกข้อความที่คนอื่นจะเห็น
-- ---------------------------------------------------------------------
create or replace function public.guard_contact()
returns trigger language plpgsql set search_path = '' as $$
declare r text; f text; v text;
  labels jsonb := '{"dorm_name":"ชื่อหอ","distance_text":"ระยะทาง","perk":"ของแถม","description":"รายละเอียดหอ","room_no":"เลขห้อง","nickname":"ชื่อเล่น","move_month":"เดือนที่ย้ายเข้า","budget":"งบประมาณ","body":"รีวิว","zone":"โซน"}';
begin
  foreach f in array tg_argv loop
    v := to_jsonb(new) ->> f;
    r := public.contact_violation(v);
    if r is not null then
      raise exception 'ช่อง "%": % · ติดต่อกันได้ผ่านเว็บหลังชำระค่าบริการเท่านั้น', coalesce(labels ->> f, f), r
        using errcode = 'P0001', hint = 'contact_info';
    end if;
  end loop;
  return new;
end $$;

create trigger posts_no_contact before insert or update on public.posts
  for each row execute function public.guard_contact('dorm_name', 'distance_text', 'perk', 'description', 'zone');
create trigger rooms_no_contact before insert or update on public.rooms
  for each row execute function public.guard_contact('room_no');
create trigger requests_no_contact before insert or update on public.requests
  for each row execute function public.guard_contact('nickname', 'move_month', 'budget');
create trigger reviews_no_contact before insert or update on public.reviews
  for each row execute function public.guard_contact('body');

revoke execute on function public.guard_contact() from public, anon, authenticated;
-- ให้หน้าเว็บเรียกตรวจล่วงหน้าได้ (แสดงคำเตือนทันทีก่อนกดส่ง) · ฐานข้อมูลยังตรวจซ้ำตอนบันทึกเสมอ
revoke execute on function public.contact_violation(text) from public, anon;
grant execute on function public.contact_violation(text) to authenticated;
