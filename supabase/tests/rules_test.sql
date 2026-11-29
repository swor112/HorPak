-- ทดสอบกติกาและสิทธิ์ในฐานข้อมูลจริงแบบไม่ทิ้งข้อมูล
-- รันใน Supabase SQL Editor: ผลจะออกมาเป็น error "ROLLBACK-TEST-RESULT ..." (ตั้งใจให้ error เพื่อยกเลิกข้อมูลทดสอบทั้งหมด)
-- ทุกบรรทัดต้องมี ✓ หรือค่าตามที่วงเล็บบอก · ถ้าเห็น FAIL แปลว่ามีช่องโหว่
do $$
declare
  a uuid := gen_random_uuid(); o uuid := gen_random_uuid(); s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
  vid bigint; pid bigint; r1 bigint; r2 bigint; req public.requests; req2 public.requests; pay public.payments;
  n int; msg text := ''; c record;
begin
  insert into auth.users (id, email, aud, role) values
    (a, 't-admin@example.test', 'authenticated', 'authenticated'), (o, 't-owner@example.test', 'authenticated', 'authenticated'),
    (s1, 't-s1@example.test', 'authenticated', 'authenticated'), (s2, 't-s2@example.test', 'authenticated', 'authenticated');
  update public.profiles set role = 'admin' where id = a;

  -- เจ้าของหอส่งยืนยันตัวตน → แอดมินอนุมัติ
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  vid := public.submit_verification('rent', 'สมพร ใจดี', '0811111111', 'baansuan', 'HS-1234', o || '/selfie.jpg');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_review_verification(vid, true);
  execute 'reset role';

  -- เจ้าของหอโพสต์ 1 โพสต์ 2 ห้อง ราคาต่างกัน (ผ่าน RLS จริง)
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, status)
    values (o, 'rent', 'mu', 'ขามเรียง', 'บ้านสวนแสงจันทร์', 'ปลอม', 18, 7, 'active') returning id into pid;
  insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, '204', 2, true, 3000, 3000) returning id into r1;
  insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, '110', 1, false, 2300, 2000) returning id into r2;
  select poster_name into c from public.posts where id = pid;
  msg := msg || format(E'\n[1] ชื่อผู้ลงประกาศถูกตั้งจากบัตร (พิมพ์ปลอมไม่ได้): %s', c.poster_name);
  begin update public.profiles set bill_until = now() + interval '1 year' where id = o; msg := msg || E'\n[2] FAIL แก้รอบบิลเองได้';
  exception when others then msg := msg || E'\n[2] เจ้าของหอแก้รอบบิลเองไม่ได้ ✓'; end;
  execute 'reset role';

  -- คนที่ยังไม่ยืนยันตัวตนลงประกาศไม่ได้
  perform set_config('request.jwt.claims', json_build_object('sub', s1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate) values (s1, 'rent', 'mu', 'x', 'x', 'x', 1, 1);
    msg := msg || E'\n[3] FAIL คนไม่ยืนยันตัวตนลงประกาศได้';
  exception when others then msg := msg || E'\n[3] คนที่ยังไม่ยืนยันตัวตนลงประกาศไม่ได้ ✓'; end;

  -- นักศึกษา 1 ขอห้อง 204
  req := public.create_request(r1, 'มายด์', '0899999999', 'mind', 'ม.ค. 70', '3,000–3,500');
  msg := msg || format(E'\n[4] ขอห้อง 204: สถานะ %s (ต้องเป็น wait)', req.status);
  select count(*) into n from public.profiles where id = o;
  msg := msg || format(E'\n[5] นักศึกษาอ่านเบอร์/LINE ของหอจากตาราง profiles ได้ %s แถว (ต้องเป็น 0)', n);
  begin perform public.get_request_contact(req.id); msg := msg || E'\n[6] FAIL เห็นข้อมูลติดต่อก่อนจ่าย';
  exception when others then msg := msg || E'\n[6] ดูข้อมูลติดต่อก่อนจ่ายครบไม่ได้ ✓'; end;
  update public.requests set status = 'open' where id = req.id;
  get diagnostics n = row_count;
  msg := msg || format(E'\n[7] นักศึกษาแก้สถานะคำขอเองเป็น open ได้ %s แถว (ต้องเป็น 0)', n);
  begin perform public.admin_review_payment(1, true); msg := msg || E'\n[8] FAIL คนทั่วไปเรียกฟังก์ชันแอดมินได้';
  exception when others then msg := msg || E'\n[8] คนทั่วไปเรียกฟังก์ชันแอดมินไม่ได้ ✓'; end;
  execute 'reset role';

  -- นักศึกษา 2 ขอห้องเดียวกัน → ไม่ได้ (ล็อก)
  perform set_config('request.jwt.claims', json_build_object('sub', s2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.create_request(r1, 'บอส', '0877777777', 'boss'); msg := msg || E'\n[9] FAIL ขอห้องที่ล็อกอยู่ได้';
  exception when others then msg := msg || E'\n[9] ห้องล็อกอยู่ คนอื่นขอไม่ได้ ✓'; end;
  select count(*) into n from public.locked_room_ids() x where x = r1;
  msg := msg || format(E'\n[10] หน้าเว็บเห็นว่าห้อง 204 ถูกล็อก: %s (ต้องเป็น true)', n = 1);
  execute 'reset role';

  -- เจ้าของหอจ่าย 79 → แอดมินอนุมัติสลิป → คำขอไปขั้นนักศึกษาจ่าย
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  pay := public.submit_payment('owner_cycle', null, o || '/slip1.jpg', 'HS000001');
  msg := msg || format(E'\n[11] ยอดที่ระบบคิดเจ้าของหอ: %s บาท (ต้องเป็น 79)', pay.amount);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_review_payment(pay.id, true);
  execute 'reset role';
  select * into req from public.requests where id = req.id;
  msg := msg || format(E'\n[12] หลังหอจ่าย: คำขอ = %s (ต้องเป็น stpay)', req.status);

  -- นักศึกษาจ่าย 1.5% → เปิดข้อมูลติดต่อ
  perform set_config('request.jwt.claims', json_build_object('sub', s1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  pay := public.submit_payment('student_fee', req.id, s1 || '/slip2.jpg', 'HS000002');
  msg := msg || format(E'\n[13] ยอดที่ระบบคิดนักศึกษา: %s บาท (ต้องเป็น 45 = 3,000 × 1.5%%)', pay.amount);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_review_payment(pay.id, true);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', s1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select * into c from public.get_request_contact(req.id);
  msg := msg || format(E'\n[14] จ่ายครบแล้วนักศึกษาเห็น: %s · %s · LINE %s · รหัสส่วนลด %s', c.name, c.phone, c.line_id, c.discount_code);
  execute 'reset role';

  -- กติกา 2 ชม.: รอบบิลหมด → นักศึกษา 2 ขอห้อง 110 → หอไม่จ่ายทัน → ปิดทุกประกาศ
  update public.profiles set bill_until = now() - interval '1 minute' where id = o;
  perform set_config('request.jwt.claims', json_build_object('sub', s2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  req2 := public.create_request(r2, 'บอส', '0877777777', 'boss');
  execute 'reset role';
  msg := msg || format(E'\n[15] รอบบิลหมด แล้วมีคนขอห้อง 110: สถานะ %s (ต้องเป็น wait)', req2.status);
  update public.requests set owner_deadline = now() - interval '1 minute' where id = req2.id;
  perform public.expire_due();
  select status, expire_reason into c from public.requests where id = req2.id;
  msg := msg || format(E'\n[16] หลังครบเวลา: คำขอ %s (%s) · ประกาศ %s (ต้องเป็น expired/owner/hidden)', c.status, c.expire_reason, (select status from public.posts where id = pid));
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.confirm_posts(pid);
  execute 'reset role';
  msg := msg || format(E'\n[17] เจ้าของกดยืนยันประกาศ: ประกาศ %s (ต้องเป็น active)', (select status from public.posts where id = pid));

  raise exception 'ROLLBACK-TEST-RESULT%', msg;
end $$;
