-- =====================================================================
-- ตัวตรวจข้อมูลติดต่อ: ปิดช่องที่สแปมพนันใช้หลบ
--   * ตัวอักษร/ตัวเลขเต็มความกว้าง (ｘ９９ｓｌｏｔ．ｃｏｍ) และจุดแบบ 。．｡
--   * เขียนจุดเป็นคำ: dot / ดอท / (ดอท) / [.] / (.) และเว้นวรรครอบจุด (x99slot . com)
--   * นามสกุลเว็บที่สแปมใช้บ่อย (.vip .bet .club .live .win .top .casino ...)
-- ทำไมใช้ "รายการนามสกุลเว็บ" ไม่ใช้รูปแบบทั่วไป [a-z]{2,10}:
--   รูปแบบทั่วไปจับตัวย่อภาษาอังกฤษที่ไม่เว้นวรรคหลังจุดผิด เช่น B.Sc, Mr.Somchai, Co.Ltd, St.Paul, photo.jpg
--   รายการขยายครอบคลุมโดเมนสแปมจริงโดยไม่จับตัวย่อเหล่านี้ (ตัวย่อไทย ม.ใหม่ / มมส. / 3.5 กม. ไม่โดนอยู่แล้ว
--   เพราะหน้าจุดต้องเป็นอักษรอังกฤษ/ตัวเลข และหลังจุดต้องเป็นอักษรอังกฤษ)
-- คงเป็น immutable + ไม่อ่านตาราง · คำต้องห้ามที่แอดมินแก้ได้อยู่ใน spam_violation() (ไฟล์ถัดไป)
-- =====================================================================

-- ทำข้อความให้เป็นรูปมาตรฐานก่อนตรวจ (ใช้ร่วมกับ spam_violation และตอนบันทึก blocked_terms)
--   1) NFKC: อักษร/ตัวเลขเต็มความกว้าง, อักษรคณิตศาสตร์ 𝐮𝐟𝐚, อักษรวงกลม ⓤⓕⓐ, เว้นวรรคพิเศษส่วนใหญ่ → แบบปกติ
--      แต่ NFKC แยกสระอำ (U+0E33) เป็น นิคหิต+สระอา จึงรวมกลับ
--   2) ลบอักขระล่องหน/variation selector/keycap · เว้นวรรคพิเศษที่เหลือ (NBSP, U+202F, U+2000–U+200A ...) → เว้นวรรค
--   3) ตัวเลขไทย → 0-9 · ขีดยูนิโค้ด (‐ ‒ – — ―  −) → - · จุดแบบอื่น → . · อักษรซีริลลิก/กรีกหน้าเหมือน (а е о р с х у і ο) → a-z
--   4) ตัวพิมพ์เล็ก
create or replace function public.text_fold(p text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select lower(translate(
    regexp_replace(
      regexp_replace(replace(normalize(p, NFKC), E'\u0E4D\u0E32', E'\u0E33'),
        '[\u200B-\u200F\u2060-\u2064\uFEFF\uFE00-\uFE0F\u20E3\u00AD\u034F\u180E]', '', 'g'),
      '[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]', ' ', 'g'),
    '๐๑๒๓๔๕๖๗๘๙０１２３４５６７８９。．｡＠：／' || E'\u2010\u2011\u2012\u2013\u2014\u2015\u2212'
      || 'аеорсхуіѕјАЕОРСХУІЅЈοΟ',
    '01234567890123456789...@:/' || '-------' || 'aeopcxyisjAEOPCXYISJoO'));
$$;
-- contact_violation ไม่ใช่ security definer จึงต้องให้ role ที่เรียกมันใช้ฟังก์ชันนี้ได้ด้วย
revoke execute on function public.text_fold(text) from public, anon;
grant execute on function public.text_fold(text) to authenticated, service_role;

create or replace function public.contact_violation(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare lo text; u text; d text; i int; variants text[];
  -- นามสกุลเว็บ: ชุดเดิม + ที่สแปมพนันใช้บ่อย
  tld constant text := '(com|net|org|me|co|io|ly|link|th|app|page|site|xyz|gl|to|cc|in|info|biz|shop|online'
    || '|vip|bet|club|live|win|top|casino|pro|fun|asia|game|games|bio|store|uk|ws|cn|ru|life|world|today|news'
    || '|icu|cyou|cfd|sbs|click|space|website|tech|host|blog|lol|pw|cloud|poker|bingo|lotto|gg|mobi|tk|ga|cf'
    || '|vn|kh|sg|jp|hk|ai|dev|bz|su|eu|bid)';
  -- ไม่ใส่นามสกุลที่ซ้ำคำทั่วไปในประกาศหอ เช่น .tv (smart.tv) .ac (แอร์ ac) .ml (500.ml) .zone .one .team
begin
  if p is null or btrim(p) = '' then return null; end if;
  p := left(p, 5000);   -- ช่องที่ยาวที่สุดในเว็บ 2,500 ตัว · กันข้อความยาวผิดปกติกินเวลา regex

  -- 1) ตรวจหลายรูปแบบตามลำดับ (ข้ามรูปที่ซ้ำกัน)
  --    (ก) รูปแบบเดิมทุกตัวอักษร (ล้างอักขระล่องหนชุดเดิม + ตัวเลขไทย/เต็มความกว้าง + ตัวพิมพ์เล็ก)
  --        รับประกันว่าข้อความที่ตัวเดิมเคยจับได้ ยังโดนจับเหมือนเดิม
  --    (ข) แบบ (ก) + เว้นวรรคพิเศษ (NBSP U+00A0, U+202F, U+2000–U+200A ...) → เว้นวรรค
  --        Postgres ไม่นับอักขระเหล่านี้เป็น \s จึงเคยใช้แทรกหลบเบอร์ได้ (0␣81␣234␣5678)
  --    (ค) รูปมาตรฐานใหม่ text_fold (NFKC, อักษรหน้าเหมือน, ขีดยูนิโค้ด, จุดแบบอื่น)
  --        แยกรอบเพราะการแปลง ｃ → c อาจทำให้คำติดกันจนรูปแบบเดิมไม่ตรง เช่น "fbｃ" → "fbc"
  variants := array[lower(translate(regexp_replace(p, '[\u200B-\u200F\u2060\uFEFF\uFE0F\u20E3\u00AD]', '', 'g'),
                                    '๐๑๒๓๔๕๖๗๘๙０１２３４５６７８９', '01234567890123456789'))];
  lo := regexp_replace(variants[1], '[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]', ' ', 'g');
  if lo <> all (variants) then variants := variants || lo; end if;
  lo := public.text_fold(p);
  if lo <> all (variants) then variants := variants || lo; end if;

  foreach lo in array variants loop
    -- 2) ลิงก์ / เว็บไซต์ / อีเมล / ไอดี @
    --    u = สำเนาสำหรับตรวจลิงก์ที่แปลงจุดแบบหลบเลี่ยงกลับเป็น "." (ไม่ใช้กับการตรวจอื่น จะได้ไม่จับผิดเพิ่ม)
    u := lo;
    u := regexp_replace(u, '(ดอท|ด็อท|ดอต)\s*คอม', '.com', 'g');
    u := regexp_replace(u, '(ดอท|ด็อท|ดอต)\s*(เน็ต|เน็ท)', '.net', 'g');
    u := regexp_replace(u, '[\[\(\{]\s*(\.|dot|ดอท|ด็อท|ดอต)\s*[\]\)\}]', '.', 'g');   -- [.] (.) {.} (dot) [ดอท]
    u := regexp_replace(u, '\s*(\mdot\M|ดอท|ด็อท|ดอต)\s*', '.', 'g');                  -- ufabet dot com / x99slot ดอท com
    u := regexp_replace(u, '\s+\.\s*', '.', 'g');                                       -- x99slot . com / x99slot .com
    -- เว้นวรรคหลังจุดอย่างเดียว ("abc. com") ปกติเป็นการจบประโยค จึงรวมเฉพาะนามสกุลหลักที่ไม่ใช่คำทั่วไป
    u := regexp_replace(u, '([a-z0-9-])\.\s+(com|net|org|xyz)([^a-z0-9]|$)', '\1.\2\3', 'g');
    u := regexp_replace(u, '\.c0m([^a-z0-9]|$)', '.com\1', 'g');                         -- .c0m (เลขศูนย์แทนตัว o)
    -- จุลภาค/จุดกลมแทนจุด (x99slot,com / x99slot•com): เฉพาะ .com และหน้าต้องมีตัวอักษร
    -- ไม่รวม .net เพราะ "ราคา 3500, net" / "wifi, net" จะโดนจับผิด
    u := regexp_replace(u, '([a-z][a-z0-9-]*)\s*[,•·∙●]\s*(com)([^a-z0-9]|$)', '\1.\2\3', 'g');

    if lo ~ '(https?://|www\.)' or u ~ '(https?://|www\.)'
       or lo ~ ('[a-z0-9-]+\.' || tld || '([^a-z0-9]|$)') or u ~ ('[a-z0-9-]+\.' || tld || '([^a-z0-9]|$)') then
      return 'ห้ามใส่ลิงก์หรือชื่อเว็บไซต์';
    end if;
    if lo ~ '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' or u ~ '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then return 'ห้ามใส่อีเมล'; end if;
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
    -- เบอร์ที่คั่นด้วยสัญลักษณ์อะไรก็ได้ (, : ; อีโมจิ เว้นวรรคหลายตัว) แต่ต้องเป็นรูปเบอร์ไทยเท่านั้น
    -- 0X(X)(X) ตามด้วยอีก 2 ชุด ชุดละ 3–4 หลัก เช่น 08,1234,5678 · 08😀1234😀5678 · 081  234  5678
    -- ไม่จับ "3,500" / "08:00–20:00" / "ห้อง 01, 02, 03" / "01/12/2569" เพราะชุดถัดไปสั้นกว่า 3 หลัก
    if d ~ '(^|[^0-9])(0[0-9]{1,3}|66[0-9]{0,2})[^0-9a-zก-๛]{1,6}[0-9]{3,4}[^0-9a-zก-๛]{1,6}[0-9]{3,4}([^0-9]|$)'
       or d ~ '(^|[^0-9])0[^0-9a-zก-๛]{1,3}[689]([^0-9a-zก-๛]{1,3}[0-9]){8}' then
      return 'ห้ามใส่เบอร์โทรศัพท์ (รวมถึงเขียนเว้นวรรค ตัวเลขไทย หรือสะกดเป็นคำ)';
    end if;
    -- ตัวเชื่อมชุดเดิม (ขีดยูนิโค้ดถูกแปลงเป็น - ในรอบ (ค) อยู่แล้ว ไม่เพิ่มที่นี่เพื่อไม่ให้รอบ (ก) ต่างจากเดิม)
    for i in 1..3 loop
      d := regexp_replace(d, '([0-9])[[:space:]\-._/\\()*|+~#=]{1,3}([0-9])', '\1\2', 'g');
    end loop;
    -- เบอร์ไทย: ชุดตัวเลขที่ขึ้นต้น 0 หรือ 66 ยาว 9 หลักขึ้นไป หรือมีเลขมือถือ 0[689]xxxxxxxx อยู่ข้างใน
    if d ~ '(^|[^0-9])(0|66)[0-9]{8,}' or d ~ '0[689][0-9]{8}' then
      return 'ห้ามใส่เบอร์โทรศัพท์ (รวมถึงเขียนเว้นวรรค ตัวเลขไทย หรือสะกดเป็นคำ)';
    end if;
  end loop;

  return null;
end $$;
-- สิทธิ์เดิม: หน้าเว็บเรียกตรวจล่วงหน้าได้ (create or replace คงสิทธิ์เดิมไว้ ใส่ซ้ำเพื่อความชัดเจน)
revoke execute on function public.contact_violation(text) from public, anon;
grant execute on function public.contact_violation(text) to authenticated;
