-- ทดสอบกติกาค่าจอง 3% และสิทธิ์ในฐานข้อมูลแบบไม่ทิ้งข้อมูล
-- รันใน Supabase SQL Editor: ผลจะออกมาเป็น error "ROLLBACK-TEST-RESULT ..." (ตั้งใจให้ error เพื่อยกเลิกข้อมูลทดสอบทั้งหมด)
-- ทุกบรรทัดต้องมี ✓ หรือค่าตามที่วงเล็บบอก · ถ้าเห็น FAIL แปลว่ามีช่องโหว่
do $$
declare
  a uuid := gen_random_uuid(); o uuid := gen_random_uuid(); s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
  pid bigint; rpid bigint; r1 bigint; r2 bigint; r3 bigint; req public.requests; req2 public.requests; req3 public.requests;
  pay public.payments; res jsonb; n int; msg text := ''; c record; calls0 int; vid_dummy uuid;
  rid bigint; tx text; bad text; h text; e text;
  q1 uuid; q2 uuid; q3 uuid; w uuid; ws uuid[] := '{}'; v bigint[] := '{}'; nmark bigint; m1 bigint; m2 bigint; i int; rr public.review_reports;
  as_user text := 'select set_config(''request.jwt.claims'', json_build_object(''sub'', %L, ''role'', ''authenticated'')::text, true)';
begin
  insert into auth.users (id, email, aud, role) values
    (a, 't-admin@example.test', 'authenticated', 'authenticated'), (o, 't-owner@example.test', 'authenticated', 'authenticated'),
    (s1, 't-s1@example.test', 'authenticated', 'authenticated'), (s2, 't-s2@example.test', 'authenticated', 'authenticated');
  -- บัญชีทดสอบทุกบัญชียอมรับเงื่อนไขแล้ว (หน้าต่างครั้งแรกทดสอบแยก) · ถูก rollback พร้อมทั้งชุด
  alter table public.profiles alter column terms_accepted_at set default now();
  update public.profiles set terms_accepted_at = now() where id in (a, o, s1, s2);
  update public.profiles set role = 'admin' where id = a;
  -- เจ้าของหอผ่านการยืนยันตัวตนแล้ว (ขั้นตอนยืนยันตัวตนทดสอบแยก)
  update public.profiles set verify_status = 'approved', verified_name = 'สมพร ใจดี', phone = '0811111111', line_id = 'baansuan' where id = o;

  -- เจ้าของหอโพสต์ 1 โพสต์ 2 ห้อง + ประกาศขายต่อสัญญา 1 ห้อง (ผ่าน RLS จริง)
  execute format(as_user, o); execute 'set local role authenticated';
  insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
    values (o, 'rent', 'mu', 'ขามเรียง', 'บ้านสวนแสงจันทร์', 'x', 18, 7) returning id into pid;
  insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, '204', 2, true, 3000, 3000) returning id into r1;
  insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, '110', 1, false, 2300, 2300) returning id into r2; -- ค่าจองหอคิดจากเงินประกัน (2,300 × 3% = 69)
  insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, contract_end, dorm_consent)
    values (o, 'resale', 'mu', 'ขามเรียง', 'หอขายต่อ', 'x', 18, 7, current_date + 120, true) returning id into rpid;
  insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit, ask_price) values (rpid, '301', 3, true, 2900, 0, 9000) returning id into r3;
  msg := msg || E'\n[1] ขายต่อสัญญาลงได้โดยไม่ต้องมีเงินประกัน (ไม่มีค่าบริการ 2% แล้ว) ✓';
  execute 'reset role';

  -- [2] นักศึกษา 1 จองห้อง 204 → รอชำระค่าจอง 3% ของ 3,000 = 90 บาท
  execute format(as_user, s1); execute 'set local role authenticated';
  req := public.create_request(r1, 'มายด์', '0899999999', 'mind', 'ม.ค. 70', '3,000–3,500');
  msg := msg || format(E'\n[2] จองห้อง 204: สถานะ %s ค่าจอง %s บาท หมดเวลาใน %s นาที (ต้องเป็น stpay / 90 / 30)',
    req.status, req.student_fee, round(extract(epoch from req.student_deadline - now()) / 60));
  begin perform public.get_request_contact(req.id); msg := msg || E'\n[3] FAIL เห็นข้อมูลติดต่อก่อนชำระ';
  exception when others then msg := msg || E'\n[3] ดูข้อมูลติดต่อก่อนชำระไม่ได้ ✓'; end;
  begin perform public.submit_payment('owner_cycle', null, s1 || '/x.jpg', 'X'); msg := msg || E'\n[4] FAIL ยังจ่ายค่าบริการแบบเก่าได้';
  exception when others then msg := msg || E'\n[4] ค่าบริการแบบเก่า (79 บาท / 2% / 1.5%) จ่ายไม่ได้แล้ว ✓'; end;
  begin perform public.booking_record_slip(s1, req.id, s1 || '/x.jpg', true, 'FAKE', 90, null); msg := msg || E'\n[5] FAIL ผู้ใช้อนุมัติสลิปตัวเองได้';
  exception when others then msg := msg || E'\n[5] ผู้ใช้เรียกฟังก์ชันอนุมัติสลิปเองไม่ได้ (เฉพาะระบบตรวจสลิป) ✓'; end;
  begin update public.requests set status = 'open' where id = req.id; msg := msg || E'\n[6] FAIL ผู้จองสั่งแก้ตารางการจองตรงๆ ได้';
  exception when insufficient_privilege then msg := msg || E'\n[6] ผู้จองแก้สถานะเป็นจองสำเร็จเองไม่ได้ ✓'; end;
  execute 'reset role';

  -- [7] คนอื่นจองห้องที่ล็อกอยู่ไม่ได้
  execute format(as_user, s2); execute 'set local role authenticated';
  begin perform public.create_request(r1, 'บอส', '0877777777', 'boss'); msg := msg || E'\n[7] FAIL จองห้องที่ล็อกอยู่ได้';
  exception when others then msg := msg || E'\n[7] ห้องล็อกอยู่ คนอื่นจองไม่ได้ ✓'; end;
  execute 'reset role';

  -- [8–10] ระบบตรวจสลิป (service_role) : ยอดไม่ตรง → ไม่ผ่าน · ยอดตรง → จองสำเร็จ
  select count(*) into calls0 from net.calls;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  begin perform public.booking_record_slip(s1, req.id, s1 || '/slip1.jpg', true, 'TX-1', 89, null); msg := msg || E'\n[8] FAIL ยอดไม่ตรงก็ผ่าน';
  exception when others then msg := msg || E'\n[8] ยอดในสลิปไม่ตรงค่าจอง ไม่ผ่าน ✓'; end;
  res := public.booking_record_slip(s1, req.id, s1 || '/slip1.jpg', true, 'TX-1', 90, '{"amount":90}');
  execute 'reset role';
  select * into req from public.requests where id = req.id;
  select * into pay from public.payments where id = (res ->> 'payment_id')::bigint;
  msg := msg || format(E'\n[9] สลิปผ่าน: %s · คำขอ %s · สลิป %s ตรวจโดย %s · ห้อง %s (ต้องเป็น open/open/approved/slipok/reserved)', res ->> 'status', req.status, pay.status, pay.verified_by,
    (select status from public.rooms where id = r1));
  -- เลิกใช้แจ้งเตือน LINE แล้ว (20261218000005) การชำระต้องไม่ยิง Edge Function ใดๆ
  msg := msg || format(E'\n[10] ชำระแล้วไม่ยิงแจ้งเตือน LINE: %s ครั้ง (ต้องเป็น 0)', (select count(*) from net.calls) - calls0);

  -- [11] เจ้าของหอเห็นเบอร์ผู้จอง · ผู้จองเห็นแค่ชื่อผู้ลงประกาศ + รหัสการจอง
  execute format(as_user, o); execute 'set local role authenticated';
  select * into c from public.get_request_contact(req.id);
  msg := msg || format(E'\n[11] เจ้าของหอเห็นผู้จอง: %s · %s · LINE %s', c.name, c.phone, c.line_id);
  execute 'reset role';
  execute format(as_user, s1); execute 'set local role authenticated';
  select * into c from public.get_request_contact(req.id);
  msg := msg || format(E'\n[12] ผู้จองเห็นเจ้าของโพสต์: %s · %s · LINE %s · รหัส %s', c.name, c.phone, c.line_id, c.discount_code);
  execute 'reset role';

  -- [13] สลิปเดิม (เลขอ้างอิงเดิม) ใช้จองห้องอื่นไม่ได้
  execute format(as_user, s1); execute 'set local role authenticated';
  req2 := public.create_request(r2, 'มายด์', '0899999999', 'mind');
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  begin perform public.booking_record_slip(s1, req2.id, s1 || '/slip1-copy.jpg', true, 'TX-1', req2.student_fee, null); msg := msg || E'\n[13] FAIL สลิปซ้ำใช้ได้';
  exception when others then msg := msg || E'\n[13] สลิปเดิมใช้ซ้ำไม่ได้ ✓'; end;
  execute 'reset role';

  -- [14] ไม่ชำระทันเวลา → ห้องกลับมาให้จองได้ · โอนช้าแต่ห้องยังว่าง → ฟื้นการจอง
  update public.requests set student_deadline = now() - interval '1 minute' where id = req2.id;
  perform public.expire_due();
  select status, expire_reason into c from public.requests where id = req2.id;
  msg := msg || format(E'\n[14] หมดเวลาชำระ: %s/%s · ห้อง 110 ถูกล็อก %s (ต้องเป็น expired/student/false)', c.status, c.expire_reason,
    exists (select 1 from public.locked_room_ids() x where x = r2));
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  res := public.booking_record_slip(s1, req2.id, s1 || '/slip2.jpg', true, 'TX-2', req2.student_fee, null);
  execute 'reset role';
  msg := msg || format(E'\n[15] โอนช้าแต่ห้องยังว่าง: %s · คำขอ %s (ต้องเป็น open/open) · ค่าจอง %s บาท (ต้องเป็น 69)', res ->> 'status',
    (select status from public.requests where id = req2.id), req2.student_fee);

  -- [16] ขายต่อสัญญา: 3% ของมูลค่าสัญญา 9,000 = 270 · ส่งให้แอดมินตรวจเอง → ไม่หมดเวลาระหว่างรอ → อนุมัติแล้วจองสำเร็จ
  insert into storage.objects (bucket_id, name) values ('slips', s2 || '/slip3.jpg');
  execute format(as_user, s2); execute 'set local role authenticated';
  req3 := public.create_request(r3, 'บอส', '0877777777', 'boss');
  pay := public.submit_payment('booking_fee', req3.id, s2 || '/slip3.jpg', 'HS3');
  execute 'reset role';
  msg := msg || format(E'\n[16] ขายต่อสัญญา: ค่าจอง %s บาท · สลิปรอแอดมิน %s บาท (ต้องเป็น 270/270)', req3.student_fee, pay.amount);
  update public.payments set created_at = now() - interval '2 minutes' where id = pay.id; -- ส่งสลิปก่อนหมดเวลา
  update public.requests set student_deadline = now() - interval '1 minute' where id = req3.id;
  perform public.expire_due();
  msg := msg || format(E'\n[17] ส่งสลิปก่อนหมดเวลา ระหว่างรอตรวจ: %s (ต้องเป็น stpay)', (select status from public.requests where id = req3.id));
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_review_payment(pay.id, true);
  execute 'reset role';
  msg := msg || format(E'\n[18] แอดมินอนุมัติ: คำขอ %s สลิป %s (ต้องเป็น open/admin)', (select status from public.requests where id = req3.id),
    (select verified_by from public.payments where id = pay.id));

  -- [19] เจ้าของหอแจ้งห้อง 204 เต็ม (ผู้จองไม่ได้ห้อง): ภายใน 72 ชม. ทำไม่ได้ · ครบแล้ว → ห้องเต็ม + แจ้งผู้จองให้กดขอคืนเงินเอง (20261220000007)
  execute format(as_user, o); execute 'set local role authenticated';
  begin perform public.set_room_status(r1, 'rented', true); msg := msg || E'\n[19a] FAIL เจ้าของเปลี่ยนสถานะห้องที่ติดจองก่อนครบ 72 ชม. ได้';
  exception when others then get stacked diagnostics e = message_text;
    msg := msg || case when e like 'ห้อง 204 ติดจองอยู่%' then E'\n[19a] ห้องติดจอง เจ้าของเปลี่ยนสถานะก่อนครบ 72 ชม. ไม่ได้ ✓' else E'\n[19a] FAIL ล้มด้วยเหตุอื่น: ' || e end; end;
  execute 'reset role';
  update public.rooms set reserved_at = now() - interval '73 hours' where id = r1;
  select count(*) into n from public.support_messages where user_id = s1 and from_admin and body like '%กดขอคืนค่าจอง 90 บาท%';
  execute format(as_user, o); execute 'set local role authenticated';
  perform public.set_room_status(r1, 'rented', true);
  execute 'reset role';
  msg := msg || format(E'\n[19] ห้องเต็ม: ห้อง %s · คำขอ %s · เรื่องที่ระบบเปิดเอง %s · แจ้งให้กดขอคืนเงิน %s (ต้องเป็น rented · expired · 0 · 1)',
    (select status from public.rooms where id = r1), (select status from public.requests where id = req.id),
    (select count(*) from public.disputes d join public.payments pa on pa.id = d.payment_id where pa.request_id = req.id),
    (select count(*) from public.support_messages where user_id = s1 and from_admin and body like '%กดขอคืนค่าจอง 90 บาท%') - n);
  execute format(as_user, s2); execute 'set local role authenticated';
  begin perform public.set_room_status(r1, 'available'); msg := msg || E'\n[19b] FAIL คนอื่นแก้สถานะห้องได้';
  exception when others then msg := msg || E'\n[19b] คนอื่นแก้สถานะห้องไม่ได้ ✓'; end;
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  perform public.set_room_status(r1, 'available');
  execute 'reset role';

  -- [20] จองซ้อน: s2 จอง 204 ที่ว่างแล้ว · s1 โอนช้าของการจองที่หมดเวลา → ห้องไม่ว่าง → แจ้งให้กดขอคืนเงินเอง และกดขอได้จริง
  update public.requests set created_at = now() - interval '1 day' where student_id = s2;
  execute format(as_user, s2); execute 'set local role authenticated';
  req3 := public.create_request(r1, 'บอส', '0877777777', 'boss');
  execute 'reset role';
  update public.requests set status = 'expired', expire_reason = 'student' where id = req2.id; -- จำลองการจองที่หมดเวลาของ s1
  delete from public.payments where request_id = req2.id;
  update public.requests set room_id = r1 where id = req2.id;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
  res := public.booking_record_slip(s1, req2.id, s1 || '/slip4.jpg', true, 'TX-4', req2.student_fee, null);
  execute 'reset role';
  execute format(as_user, s1); execute 'set local role authenticated';
  perform public.open_dispute((res ->> 'payment_id')::bigint, 'refund', 'ห้องไม่ว่างแล้ว', 'room_taken');
  execute 'reset role';
  msg := msg || format(E'\n[20] โอนช้าแต่ห้องมีคนจองแล้ว: %s · ลูกค้ากดขอคืนเงินได้ %s (ต้องเป็น refund/t)', res ->> 'status',
    exists (select 1 from public.disputes d join public.payments pa on pa.id = d.payment_id where pa.request_id = req2.id and d.kind = 'refund'));

  -- [20b] ติดจองครบ 72 ชม. แล้วเงียบ → ห้องเต็มเอง · มีเรื่องขอคืนเงินค้าง → ไม่เปลี่ยน
  update public.rooms set reserved_at = now() - interval '73 hours' where id = r2; -- ห้อง 110 ติดจองจาก [15]
  update public.rooms set reserved_at = now() - interval '73 hours' where id = r3; -- ห้องขายต่อ ติดจองจาก [18]
  insert into public.disputes (payment_id, opened_by, kind, detail)
    select id, payer_id, 'refund', 'ไม่พอใจ' from public.payments where request_id = (select id from public.requests where room_id = r3 and status = 'open') and status = 'approved';
  perform public.expire_due();
  msg := msg || format(E'\n[20b] ติดจองครบ 72 ชม.: ห้อง 110 %s · ห้องที่ขอคืนเงินอยู่ %s (ต้องเป็น rented/reserved)',
    (select status from public.rooms where id = r2), (select status from public.rooms where id = r3));
  -- [20c] แอดมินคืนเงินแล้ว → การจองถูกยกเลิก ห้องกลับเป็นว่าง
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_update_dispute((select d.id from public.disputes d join public.payments pa on pa.id = d.payment_id join public.requests rq on rq.id = pa.request_id
    where rq.room_id = r3 and d.status = 'open' limit 1), 'refunded', null, 270, 'TX-REFUND');
  execute 'reset role';
  msg := msg || format(E'\n[20c] คืนเงินแล้ว: ห้องขายต่อ %s (ต้องเป็น available)', (select status from public.rooms where id = r3));

  -- [21] ตั้งค่าและภาพรวมแอดมิน
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  begin perform public.admin_update_settings('{"booking_rate": 0.5}'); msg := msg || E'\n[21] FAIL ตั้งค่าจอง 50% ได้';
  exception when others then msg := msg || E'\n[21] ตั้งค่าจองเกิน 20% ไม่ได้ ✓'; end;
  perform public.admin_update_settings('{"booking_rate": 0.05, "booking_pay_min": 45}');
  res := public.admin_dashboard(30);
  execute 'reset role';
  msg := msg || format(E'\n[22] ตั้งค่าใหม่ %s%% / %s นาที · รายได้ค่าจองในภาพรวม %s บาท (ต้องเป็น 5/45/429 = 90 + 270 + 69)',
    (select booking_rate * 100 from public.app_settings), (select booking_pay_min from public.app_settings), res -> 'revenue' ->> 'booking_fee');

  -- [23–25] ถูกใจประกาศ: เห็น/แก้ได้เฉพาะของตัวเอง
  execute format(as_user, s1); execute 'set local role authenticated';
  insert into public.favorites (user_id, post_id) values (s1, pid);
  begin insert into public.favorites (user_id, post_id) values (s2, rpid); msg := msg || E'\n[23] FAIL กดถูกใจแทนคนอื่นได้';
  exception when others then msg := msg || E'\n[23] กดถูกใจแทนคนอื่นไม่ได้ ✓'; end;
  execute 'reset role';
  execute format(as_user, s2); execute 'set local role authenticated';
  select count(*) into n from public.favorites;
  msg := msg || format(E'\n[24] คนอื่นเห็นรายการถูกใจของ s1: %s แถว (ต้องเป็น 0)', n);
  delete from public.favorites where user_id = s1;
  execute 'reset role';
  msg := msg || format(E'\n[25] คนอื่นลบรายการถูกใจของ s1 ไม่ได้: เหลือ %s (ต้องเป็น 1)', (select count(*) from public.favorites where user_id = s1));

  -- [26–31] รีวิว: เฉพาะลูกค้าที่เคยชำระค่าจองในโพสต์นั้น · 1 คน 1 รีวิวต่อโพสต์ · แก้ได้
  insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 't-nobody@example.test', 'authenticated', 'authenticated') returning id into vid_dummy;
  execute format(as_user, vid_dummy); execute 'set local role authenticated';
  begin perform public.submit_user_review(o, 5, 'ดีมาก'); msg := msg || E'\n[26] FAIL บัญชีที่ไม่เคยจองรีวิวได้';
  exception when others then msg := msg || E'\n[26] บัญชีที่ไม่เคยจอง/ชำระ รีวิวไม่ได้ ✓'; end;
  begin insert into public.reviews (post_id, request_id, author_id, stars, body) values (pid, req.id, vid_dummy, 5, 'x'); msg := msg || E'\n[27] FAIL เขียนรีวิวตรงเข้าตารางได้';
  exception when others then msg := msg || E'\n[27] เขียนรีวิวตรงเข้าตารางไม่ได้ (ต้องผ่านฟังก์ชัน) ✓'; end;
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  begin perform public.submit_user_review(o, 5, 'หอเราดีที่สุด'); msg := msg || E'\n[28] FAIL เจ้าของรีวิวโพสต์ตัวเองได้';
  exception when others then msg := msg || E'\n[28] เจ้าของรีวิวโพสต์ตัวเองไม่ได้ ✓'; end;
  execute 'reset role';
  execute format(as_user, s1); execute 'set local role authenticated';
  perform public.submit_user_review(o, 4, 'ห้องสะอาด เจ้าของใจดี');
  begin perform public.submit_user_review(o, 6, 'x'); msg := msg || E'\n[29] FAIL ให้ 6 ดาวได้';
  exception when others then msg := msg || E'\n[29] ให้ดาวเกิน 5 ไม่ได้ ✓'; end;
  begin perform public.submit_user_review(o, 3, 'โทร 0812345678'); msg := msg || E'\n[30] FAIL ใส่เบอร์ในรีวิวได้';
  exception when others then msg := msg || E'\n[30] ใส่เบอร์โทรในรีวิวไม่ได้ ✓'; end;
  execute 'reset role';
  update public.reviews set updated_at = now() - interval '5 minutes' where author_id = s1;
  execute format(as_user, s1); execute 'set local role authenticated';
  perform public.submit_user_review(o, 5, 'แก้รีวิว: ดีมาก');
  execute 'reset role';
  select count(*), max(stars) into c from public.reviews where author_id = s1 and post_id = pid;
  msg := msg || format(E'\n[31] ลูกค้ารีวิวแล้วแก้: มี %s รีวิว %s ดาว (ต้องเป็น 1 / 5)', c.count, c.max);

  -- [31a–31f] เจ้าของโพสต์ตอบรีวิว
  rid := (select id from public.reviews where author_id = s1 and post_id = pid); -- หา id ไว้ก่อน: สวมบทผู้ใช้แล้วค้นด้วย author_id ไม่ได้ (20261222000003)
  msg := msg || format(E'\n[31a] เจ้าของโพสต์ได้แจ้งเตือนรีวิวใหม่ %s รายการ (ต้องเป็น 1)',
    (select count(*) from public.notifications where user_id = o and title like 'มีรีวิวใหม่%'));
  execute format(as_user, s2); execute 'set local role authenticated';
  begin perform public.reply_review(rid, 'ขอบคุณครับ'); msg := msg || E'\n[31b] FAIL คนอื่นตอบรีวิวแทนเจ้าของได้';
  exception when others then msg := msg || E'\n[31b] คนที่ไม่ใช่เจ้าของโพสต์ตอบรีวิวไม่ได้ ✓'; end;
  begin update public.reviews set owner_reply = 'x' where id = rid; get diagnostics n = row_count;
    msg := msg || format(E'\n[31c] แก้คำตอบตรงในตาราง %s แถว (ต้องเป็น 0)', n);
  exception when others then msg := msg || E'\n[31c] แก้คำตอบตรงในตารางไม่ได้ ✓'; end;
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  begin perform public.reply_review(rid, 'แอดไลน์ baansuan นะครับ'); msg := msg || E'\n[31d] FAIL ใส่ LINE ในคำตอบได้';
  exception when others then msg := msg || E'\n[31d] ใส่ LINE ในคำตอบรีวิวไม่ได้ ✓'; end;
  perform public.reply_review(rid, 'ขอบคุณที่ใช้บริการครับ');
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = s1 and title = 'ผู้ลงประกาศตอบรีวิวของคุณ';
  msg := msg || format(E'\n[31e] เจ้าของตอบรีวิวได้: "%s" · คนเขียนรีวิวได้แจ้งเตือน %s รายการ (ต้องเป็น 1)',
    (select owner_reply from public.reviews where author_id = s1 and post_id = pid), n);
  execute format(as_user, o); execute 'set local role authenticated';
  begin perform public.admin_clear_review_reply(rid); msg := msg || E'\n[31f] FAIL คนทั่วไปลบคำตอบผ่านฟังก์ชันแอดมินได้';
  exception when others then msg := msg || E'\n[31f] ฟังก์ชันลบคำตอบเรียกได้เฉพาะแอดมิน ✓'; end;
  execute 'reset role';

  -- [32–37] กระดิ่งแจ้งเตือน
  update public.profiles set account_type = 'owner' where id = o;
  update public.profiles set account_type = 'seeker' where id in (s1, s2);
  execute format(as_user, s1); execute 'set local role authenticated';
  select count(*) into n from public.notifications where kind = 'booking';
  msg := msg || format(E'\n[32] ผู้จองได้แจ้งเตือนการจองของตัวเอง %s รายการ (ต้องมากกว่า 0)', n);
  begin perform public.admin_send_notification('news', 'ข่าว', 'x', null, 'all'); msg := msg || E'\n[33] FAIL คนทั่วไปส่งแจ้งเตือนถึงทุกคนได้';
  exception when others then msg := msg || E'\n[33] คนทั่วไปส่งแจ้งเตือนกลุ่มไม่ได้ ✓'; end;
  execute 'reset role';
  execute format(as_user, s2); execute 'set local role authenticated';
  select count(*) into n from public.notifications where user_id = s1;
  msg := msg || format(E'\n[34] คนอื่นเห็นแจ้งเตือนของผู้จอง %s รายการ (ต้องเป็น 0)', n);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_send_notification('news', 'ข่าวถึงทุกคน', 'ทดสอบ', '/?kind=rent', 'all');
  perform public.admin_send_notification('update', 'ถึงคนลงประกาศ', null, null, 'seller');
  execute 'reset role';
  update public.notifications set created_at = now() + interval '1 second' where user_id is null;
  execute format(as_user, s2); execute 'set local role authenticated';
  select count(*) into n from public.notifications where user_id is null;
  msg := msg || format(E'\n[35] ผู้หาห้องเห็นข่าวกลุ่ม %s รายการ (ต้องเป็น 1 คือถึงทุกคน ไม่เห็นของคนลงประกาศ)', n);
  msg := msg || format(E'\n[36] ยังไม่อ่าน %s', public.notif_unread());
  update public.profiles set notif_seen_at = now() + interval '2 seconds' where id = s2;
  msg := msg || format(E' → เปิดกระดิ่งแล้ว %s (ต้องเป็น 0)', public.notif_unread());
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  select count(*) into n from public.notifications where user_id is null;
  msg := msg || format(E'\n[37] เจ้าของหอเห็นข่าวกลุ่ม %s รายการ (ต้องเป็น 2)', n);
  execute 'reset role';

  -- [38] กระดิ่งแอดมินไม่เห็นแจ้งเตือนส่วนตัวของผู้ใช้คนอื่น (บั๊กที่แก้แล้ว)
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.notifications where user_id is not null and user_id <> a;
  msg := msg || format(E'\n[38] แอดมินเห็นแจ้งเตือนส่วนตัวของคนอื่นในกระดิ่ง %s รายการ (ต้องเป็น 0) · จัดการประกาศกลุ่มได้ %s', n, (select count(*) from public.admin_list_notifications(50)));
  execute 'reset role';

  -- [39–40] กันสแปมพนัน/เว็บภายนอก: ข้อความสแปมต้องโดน contact_violation หรือ spam_violation อย่างน้อยหนึ่งตัว
  --          ข้อความปกติต้องไม่โดนทั้งสองตัว (ใช้คำเริ่มต้นใน blocked_terms จาก 20261217000005)
  execute format(as_user, s1); execute 'set local role authenticated';
  bad := '';
  foreach tx in array array['สล็อตเว็บตรง ฝากถอนไม่มีขั้นต่ำ x99slot', 'บาคาร่า ufabet สมัครรับโบนัส 100%', 'x99slot . com', 'x99slot(ดอท)com',
    'x 9 9 s l o t', 'x99slot.com', 'X99SLOT.COM', 'x99slot.c0m', 'x99slot.vip', 'x99slot.bet', 'x99slot .com', 'x99slot。com',
    'x99slot.com (ปิดท้ายด้วยวงเล็บ)', 'สมัคร x99slot ไลน์ @x99', 'ทักเลย x99slot', 'สมัครได้ที่ x99slot ดอทคอม', 'x99slot[.]com',
    'https://bit.ly/x99', 'เว็บสล็อต แตกง่าย 0 8 1 2 3 4 5 6 7 8', 'ｘ９９ｓｌｏｔ．ｃｏｍ', 'ufabet dot com', 'ส ล็ อ ต แตกหนัก',
    'แทงบอลออนไลน์', 'luckybet [dot] win', 'U F A B E T 168', 'ฝาก-ถอน ออโต้ 24 ชม.', 'บา-คา-ร่า', 'ใช้ PG SLOT', 'mysite. com'] loop
    if public.contact_violation(tx) is null and public.spam_violation(tx) is null then bad := bad || ' [' || tx || ']'; end if;
  end loop;
  msg := msg || case when bad = '' then E'\n[39] ข้อความสแปมพนัน 29 แบบโดนจับครบ ✓' else E'\n[39] FAIL หลุด:' || bad end;
  bad := '';
  foreach tx in array array['ใกล้ มมส ห้องสวย', 'ห้องว่าง ค่าเช่า 3500 บาท', 'ใกล้ 7-11', 'ระยะทาง 3.5 กม.', 'deadline สมัครหอ 30 พ.ย.',
    'หอพักใกล้ มมส. ราคาดี', 'ม.ใหม่ ซอย 3', 'ใกล้ร้าน 7-11 เดินได้ ออนไลน์ได้ตลอด', 'ที่จอดรถ 20 slot ฟรี', 'this lot is big',
    'จองผ่านเว็บตรงนี้ได้เลย', 'ใกล้ตู้ ATM ฝากถอนสะดวก', 'ห้องแอร์ smart tv ตู้เย็น', 'Mr.Somchai B.Sc Co.Ltd', 'ห้องสวย. Bet you will love it',
    'polka dot ผ้าม่าน', 'เวลา 8.00-20.00 น.', 'ใกล้ ม.มหาสารคาม 1.2 km.'] loop
    if public.contact_violation(tx) is not null or public.spam_violation(tx) is not null then
      bad := bad || ' [' || tx || ': ' || coalesce(public.contact_violation(tx), public.spam_violation(tx)) || ']'; end if;
  end loop;
  msg := msg || case when bad = '' then E'\n[40] ข้อความปกติ 18 แบบไม่โดนจับผิด ✓' else E'\n[40] FAIL จับผิด:' || bad end;

  -- [41] รายการคำต้องห้าม: ผู้ใช้ทั่วไปอ่าน/เพิ่มไม่ได้ · anon แตะไม่ได้ · แอดมินเห็น
  select count(*) into n from public.blocked_terms;
  msg := msg || format(E'\n[41] ผู้ใช้ทั่วไปเห็นคำต้องห้าม %s แถว (ต้องเป็น 0)', n);
  -- กฎ: RLS ให้เพิ่มคำได้เฉพาะแอดมิน ('testterm' เป็นคำที่ผ่าน check ได้ จึงล้มได้ทางเดียวคือสิทธิ์)
  begin insert into public.blocked_terms (term) values ('testterm'); raise exception using errcode = 'QA001';
  exception when sqlstate 'QA001' then msg := msg || E'\n[41b] FAIL ผู้ใช้ทั่วไปเพิ่มคำต้องห้ามได้';
    when insufficient_privilege then msg := msg || E'\n[41b] ผู้ใช้ทั่วไปเพิ่มคำต้องห้ามไม่ได้ ✓';
    when others then get stacked diagnostics e = message_text; msg := msg || E'\n[41b] FAIL ล้มด้วยเหตุผลอื่น: ' || e; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  begin perform count(*) from public.blocked_terms; msg := msg || E'\n[41c] FAIL anon อ่านคำต้องห้ามได้';
  exception when insufficient_privilege then msg := msg || E'\n[41c] anon อ่านคำต้องห้ามไม่ได้ ✓';
    when others then get stacked diagnostics e = message_text; msg := msg || E'\n[41c] FAIL ล้มด้วยเหตุผลอื่น: ' || e; end;
  begin perform public.spam_violation('x'); msg := msg || E'\n[41d] FAIL anon เรียก spam_violation ได้';
  exception when insufficient_privilege then msg := msg || E'\n[41d] anon เรียก spam_violation ไม่ได้ ✓';
    when others then get stacked diagnostics e = message_text; msg := msg || E'\n[41d] FAIL ล้มด้วยเหตุผลอื่น: ' || e; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  msg := msg || format(E'\n[41e] แอดมินเห็นคำต้องห้าม %s แถว (ต้องมากกว่า 0)', (select count(*) from public.blocked_terms));
  execute 'reset role';

  -- [42] ตัวตรวจตอนบันทึก: ใส่สแปมในประกาศไม่ได้ (hint = spam) · ใส่ LINE ยังได้ hint เดิม contact_info
  execute format(as_user, o); execute 'set local role authenticated';
  begin update public.posts set perk = 'สมัคร ufabet รับเครดิตฟรี' where id = pid; msg := msg || E'\n[42] FAIL ใส่สแปมพนันในประกาศได้';
  exception when others then get stacked diagnostics h = pg_exception_hint;
    get stacked diagnostics e = message_text;
    msg := msg || case when h = 'spam' then format(E'\n[42] ใส่สแปมพนันในประกาศไม่ได้ ✓ (hint %s ต้องเป็น spam)', h) else format(E'\n[42] FAIL ล้มด้วยเหตุผลอื่น (hint %s): %s', h, e) end; end;
  begin update public.posts set perk = 'แอดไลน์ baansuan' where id = pid; msg := msg || E'\n[42b] FAIL ใส่ LINE ในประกาศได้';
  exception when others then get stacked diagnostics h = pg_exception_hint;
    get stacked diagnostics e = message_text;
    msg := msg || case when h = 'contact_info' then format(E'\n[42b] ใส่ LINE ในประกาศไม่ได้ ✓ (hint %s ต้องเป็น contact_info)', h) else format(E'\n[42b] FAIL ล้มด้วยเหตุผลอื่น (hint %s): %s', h, e) end; end;
  execute 'reset role';

  -- [43–47] รายงานรีวิว + รายงานประกาศเหตุผล spam + แจ้งเตือนแอดมิน (ไม่มีซ่อนอัตโนมัติ)
  rid := (select id from public.reviews where author_id = s1 and post_id = pid);
  execute format(as_user, s1); execute 'set local role authenticated';
  -- กฎ: ห้ามรายงานรีวิวตัวเอง (ตรวจข้อความ error ให้ตรงกฎนี้ ไม่ใช่ล้มเพราะกฎอื่น)
  begin perform public.report_review(rid, 'spam'); msg := msg || E'\n[43] FAIL รายงานรีวิวของตัวเองได้';
  exception when others then get stacked diagnostics e = message_text;
    msg := msg || case when e = 'รายงานรีวิวของตัวเองไม่ได้' then E'\n[43] รายงานรีวิวของตัวเองไม่ได้ ✓' else E'\n[43] FAIL ล้มด้วยเหตุผลอื่น: ' || e end; end;
  execute 'reset role';
  execute format(as_user, s2); execute 'set local role authenticated';
  perform public.report_review(rid, 'spam', 'โฆษณาเว็บพนัน');
  -- กฎ: รายงานรีวิวเดิมซ้ำไม่ได้ (ต่างจากรายงานแรกที่ผ่านแค่ "เคยรายงานแล้ว")
  begin perform public.report_review(rid, 'abusive'); msg := msg || E'\n[43b] FAIL รายงานรีวิวเดิมซ้ำได้';
  exception when others then get stacked diagnostics e = message_text;
    msg := msg || case when e = 'คุณรายงานรีวิวนี้ไว้แล้ว' then E'\n[43b] รายงานรีวิวเดิมซ้ำไม่ได้ ✓' else E'\n[43b] FAIL ล้มด้วยเหตุผลอื่น: ' || e end; end;
  execute 'reset role';

  -- [43c]/[43e]/[43f] ใช้ผู้ใช้และรีวิวชุดใหม่ที่ยังไม่เคยรายงาน (q1, q2 · รีวิว v[1..11] จากผู้เขียน 11 คน)
  --   เพื่อไม่ให้เคส "ต้องโดนปฏิเสธ" ล้มเพราะกฎรายงานซ้ำ · ลบชุดนี้ทิ้งท้ายบล็อก ไม่ให้กระทบตัวเลขใน [44]–[55]
  q1 := gen_random_uuid(); q2 := gen_random_uuid();
  insert into auth.users (id, email, aud, role) values (q1, 't-q1@example.test', 'authenticated', 'authenticated'), (q2, 't-q2@example.test', 'authenticated', 'authenticated');
  nmark := coalesce((select max(id) from public.notifications), 0);
  for i in 1..11 loop
    w := gen_random_uuid(); ws := ws || w;
    insert into auth.users (id, email, aud, role) values (w, format('t-w%s@example.test', i), 'authenticated', 'authenticated');
    insert into public.requests (room_id, student_id, nickname, status) values (r1, w, 'qa', 'expired') returning id into n;
    insert into public.reviews (subject_id, post_id, request_id, author_id, stars, body) values (o, pid, n, w, 4, 'ห้องสะอาดดี') returning id into n;
    v := v || n::bigint;
  end loop;

  -- [43c] กฎ: ผู้ใช้แทรกรายงานตรงเข้าตารางไม่ได้ (ต้องผ่าน report_review) จึงตั้ง status เองไม่ได้
  --        เคสผ่านท้ายบล็อกใช้ผู้ใช้/รีวิว/เหตุผลเดียวกัน ต่างแค่ "ทางที่ใช้" → พิสูจน์ว่าที่ล้มไม่ใช่เพราะรายงานซ้ำหรือรีวิวใช้ไม่ได้
  execute format(as_user, q2); execute 'set local role authenticated';
  bad := '';
  begin insert into public.review_reports (review_id, reason) values (v[1], 'fake'); raise exception using errcode = 'QA001';
  exception when sqlstate 'QA001' then bad := bad || ' [แทรกตรงได้]';
    when insufficient_privilege then null;
    when others then get stacked diagnostics e = message_text; bad := bad || ' [แทรกตรงล้มด้วยเหตุผลอื่น: ' || e || ']'; end;
  begin insert into public.review_reports (review_id, reason, status) values (v[1], 'fake', 'actioned'); raise exception using errcode = 'QA001';
  exception when sqlstate 'QA001' then bad := bad || ' [แทรกตรงพร้อม status=actioned ได้]';
    when insufficient_privilege then null;
    when others then get stacked diagnostics e = message_text; bad := bad || ' [แทรก status ล้มด้วยเหตุผลอื่น: ' || e || ']'; end;
  begin perform public.report_review(v[1], 'fake');
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [เคสผ่านผ่าน RPC ล้ม: ' || e || ']'; end;
  msg := msg || case when bad = '' then E'\n[43c] ผู้ใช้แทรกรายงานตรง/ตั้งสถานะเองไม่ได้ แต่รายงานผ่าน report_review ได้ ✓' else E'\n[43c] FAIL' || bad end;

  -- [43e] กฎ: ไม่มีทางแก้ created_at/status เอง (สิทธิ์ตาราง + RLS + trigger) · truncate ไม่ได้
  bad := '';
  begin insert into public.review_reports (review_id, reason, created_at) values (v[2], 'spam', '2000-01-01'); raise exception using errcode = 'QA001';
  exception when sqlstate 'QA001' then bad := bad || ' [แทรกตรงพร้อม created_at ย้อนหลังได้]';
    when insufficient_privilege then null;
    when others then get stacked diagnostics e = message_text; bad := bad || ' [แทรก created_at ล้มด้วยเหตุผลอื่น: ' || e || ']'; end;
  -- เคสเทียบ: q2 มองเห็นรายงานของตัวเองใน v[1] (where ตรงแถวจริง) → ถ้าแก้ได้ 0 แถว แปลว่าเพราะสิทธิ์ ไม่ใช่หาแถวไม่เจอ
  if (select count(*) from public.review_reports where review_id = v[1] and reporter_id = q2) <> 1 then bad := bad || ' [เคสเทียบ: q2 ไม่เห็นรายงานตัวเอง]'; end if;
  begin update public.review_reports set status = 'dismissed' where review_id = v[1] and reporter_id = q2; get diagnostics n = row_count;
    if n > 0 then bad := bad || format(' [ผู้ใช้แก้ status รายงานตัวเองได้ %s แถว]', n); end if;
  exception when insufficient_privilege then null; end;
  begin update public.review_reports set created_at = '2000-01-01' where review_id = v[1] and reporter_id = q2; get diagnostics n = row_count;
    if n > 0 then bad := bad || format(' [ผู้ใช้แก้ created_at รายงานตัวเองได้ %s แถว]', n); end if;
  exception when insufficient_privilege then null; end;
  begin truncate public.review_reports; raise exception using errcode = 'QA001';
  exception when sqlstate 'QA001' then bad := bad || ' [truncate review_reports ได้]'; when insufficient_privilege then null; end;
  begin truncate public.blocked_terms; raise exception using errcode = 'QA001';
  exception when sqlstate 'QA001' then bad := bad || ' [truncate blocked_terms ได้]'; when insufficient_privilege then null; end;
  execute 'reset role';
  -- ชั้น trigger (เผื่อมีทางแทรกอื่นในอนาคต): แทรกในฐานะระบบ (ข้ามสิทธิ์ตาราง) แต่ตัวตนเป็น q2 พร้อมค่าปลอมทุกช่อง
  --   ต้องได้ created_at = ตอนนี้, status open, ผู้รายงาน = q2, ช่องผลตรวจว่าง
  insert into public.review_reports (review_id, reporter_id, reason, status, created_at, admin_note, reviewed_by, reviewed_at)
    values (v[2], o, 'spam', 'actioned', '2000-01-01', 'x', a, now()) returning * into rr;
  if rr.created_at <> now() then bad := bad || format(' [trigger ไม่บังคับ created_at: %s]', rr.created_at); end if;
  if rr.status <> 'open' then bad := bad || format(' [trigger ไม่บังคับ status: %s]', rr.status); end if;
  if rr.reporter_id is distinct from q2 then bad := bad || ' [trigger ไม่บังคับผู้รายงาน = auth.uid()]'; end if;
  if rr.admin_note is not null or rr.reviewed_by is not null or rr.reviewed_at is not null then bad := bad || ' [trigger ไม่ล้างช่องผลตรวจ]'; end if;
  msg := msg || case when bad = '' then E'\n[43e] แทรก/แก้ created_at และ status เองไม่ได้ · truncate ไม่ได้ · trigger บังคับค่าที่ถูกต้อง ✓' else E'\n[43e] FAIL' || bad end;

  -- [43f] กฎ: รายงานรีวิวได้วันละไม่เกิน 10 ครั้ง · ครั้งที่ 11 (รีวิวใหม่ที่ไม่เคยรายงาน) ต้องโดนปฏิเสธด้วยเหตุผลนี้
  --        เคสเทียบ: q2 รายงานรีวิว v[11] เดียวกันได้ → รีวิวนั้นรายงานได้จริง ต่างกันแค่จำนวนครั้งของผู้รายงาน
  bad := '';
  execute format(as_user, q1); execute 'set local role authenticated';
  for i in 1..10 loop
    begin perform public.report_review(v[i], 'spam');
    exception when others then get stacked diagnostics e = message_text; bad := bad || format(' [ครั้งที่ %s ล้ม: %s]', i, e); end;
  end loop;
  begin perform public.report_review(v[11], 'spam'); bad := bad || ' [รายงานครั้งที่ 11 ได้]';
  exception when others then get stacked diagnostics e = message_text;
    if e <> 'วันนี้รายงานครบ 10 ครั้งแล้ว ลองใหม่พรุ่งนี้' then bad := bad || ' [ครั้งที่ 11 ล้มด้วยเหตุผลอื่น: ' || e || ']'; end if; end;
  execute 'reset role';
  execute format(as_user, q2); execute 'set local role authenticated';
  begin perform public.report_review(v[11], 'spam');
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [เคสเทียบ q2 รายงาน v[11] ล้ม: ' || e || ']'; end;
  execute 'reset role';
  msg := msg || case when bad = '' then E'\n[43f] รายงานครั้งที่ 11 ในวันเดียวถูกปฏิเสธ (ครั้งที่ 1–10 ผ่าน) ✓' else E'\n[43f] FAIL' || bad end;

  -- ลบชุดทดสอบ [43c]–[43f] (ผู้ใช้ → คำขอ/รีวิว/รายงานหายตาม cascade) และแจ้งเตือนที่เกิดขึ้น
  perform set_config('request.jwt.claims', '', true);
  delete from public.review_reports where reporter_id = any(array[q1, q2]) or review_id = any(v);
  delete from auth.users where id = any(ws || array[q1, q2]);
  delete from public.notifications where id > nmark;

  execute format(as_user, s2); execute 'set local role authenticated';
  perform public.report_post(pid, 'spam', null);
  -- กฎ: ปิดเรื่องรายงานรีวิวได้เฉพาะแอดมิน
  begin perform public.admin_resolve_review_reports(rid, 'hide'); msg := msg || E'\n[43d] FAIL คนทั่วไปปิดเรื่องรายงานรีวิวได้';
  exception when others then get stacked diagnostics e = message_text;
    msg := msg || case when e like 'เฉพาะแอดมิน%' then E'\n[43d] คนทั่วไปปิดเรื่องรายงานรีวิวไม่ได้ ✓' else E'\n[43d] FAIL ล้มด้วยเหตุผลอื่น: ' || e end; end;
  msg := msg || format(E'\n[44] ผู้รายงานเห็นรายงานรีวิวของตัวเอง %s (ต้องเป็น 1)', (select count(*) from public.review_reports));
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  msg := msg || format(E'\n[45] คนอื่นเห็นรายงานรีวิวของผู้อื่น %s แถว (ต้องเป็น 0)', (select count(*) from public.review_reports));
  execute 'reset role';
  msg := msg || format(E'\n[46] แอดมินได้แจ้งเตือน: รายงานรีวิว %s · รายงานประกาศ %s (ต้องเป็น 1/1) · รีวิวถูกซ่อนอัตโนมัติ %s (ต้องเป็น false)',
    (select count(*) from public.notifications where user_id = a and link = '/admin?tab=reviews'),
    (select count(*) from public.notifications where user_id = a and link = '/admin?tab=reports'),
    (select hidden from public.reviews where id = rid));
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_resolve_review_reports(rid, 'dismiss', 'ไม่ผิดกติกา');
  execute 'reset role';
  msg := msg || format(E'\n[47] แอดมินยกเลิกรายงาน: สถานะ %s · รีวิวซ่อน %s (ต้องเป็น dismissed/false)',
    (select string_agg(distinct status, ',') from public.review_reports where review_id = rid), (select hidden from public.reviews where id = rid));

  -- [48] คำต้องห้ามที่แอดมินเพิ่ม: ระบบจัดรูป (ตัวเล็ก/เต็มความกว้าง/เว้นวรรคเกิน) · คำมีสัญลักษณ์ regex หรือสั้นเกินเพิ่มไม่ได้
  --      มีผลทันที · ปิดใช้ (active = false) แล้วเลิกจับทันที
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  insert into public.blocked_terms (term, kind) values ('  ＱＡＳＰＡＭ   Word ', 'spam') returning term into tx;
  msg := msg || format(E'\n[48] แอดมินพิมพ์ "  ＱＡＳＰＡＭ   Word " ระบบบันทึกเป็น "%s" (ต้องเป็น qaspam word)', tx);
  begin insert into public.blocked_terms (term) values ('qa.*'); msg := msg || E'\n[48b] FAIL เพิ่มคำที่มีสัญลักษณ์ regex ได้';
  exception when check_violation then msg := msg || E'\n[48b] คำที่มีสัญลักษณ์ regex เพิ่มไม่ได้ ✓'; end;
  begin insert into public.blocked_terms (term) values ('Ab '); msg := msg || E'\n[48c] FAIL เพิ่มคำสั้นกว่า 3 ตัวได้';
  exception when check_violation then msg := msg || E'\n[48c] คำสั้นกว่า 3 ตัวเพิ่มไม่ได้ ✓'; end;
  msg := msg || format(E'\n[48d] คำใหม่จับได้ทันที: "%s" (ต้องไม่ว่าง)', coalesce(public.spam_violation('ร้าน QASPAM-word ใกล้หอ'), ''));
  update public.blocked_terms set active = false where term = 'qaspam word';
  msg := msg || format(E'\n[48e] ปิดใช้แล้วเลิกจับ: %s (ต้องเป็น null)', coalesce(public.spam_violation('ร้าน QASPAM-word ใกล้หอ'), 'null'));
  execute 'reset role';

  -- [49] ข้อความเดิมที่เข้าข่ายคำต้องห้ามที่เพิ่มทีหลัง: แก้ช่องอื่นได้ (ไม่ค้าง) แต่แก้ช่องนั้นต้องผ่านการตรวจ
  execute format(as_user, o); execute 'set local role authenticated';
  update public.posts set perk = 'ห้องมุม qaoldterm' where id = pid;
  execute 'reset role';
  insert into public.blocked_terms (term) values ('qaoldterm');
  execute format(as_user, o); execute 'set local role authenticated';
  update public.posts set water_rate = 19 where id = pid; get diagnostics n = row_count;
  msg := msg || format(E'\n[49] แก้ค่าน้ำของประกาศที่มีคำต้องห้ามเดิมได้ %s แถว (ต้องเป็น 1)', n);
  begin update public.posts set perk = 'ห้องมุม qaoldterm ใหม่' where id = pid; msg := msg || E'\n[49b] FAIL แก้ช่องที่มีคำต้องห้ามแล้วบันทึกได้';
  exception when others then get stacked diagnostics h = pg_exception_hint;
    get stacked diagnostics e = message_text;
    msg := msg || case when h = 'spam' then format(E'\n[49b] แก้ช่องที่มีคำต้องห้ามไม่ได้ ✓ (hint %s ต้องเป็น spam)', h) else format(E'\n[49b] FAIL ล้มด้วยเหตุผลอื่น (hint %s): %s', h, e) end; end;
  -- [50] ตัวตรวจสแปมครอบคลุมตารางอื่นด้วย (เลขห้อง)
  begin insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'ufa168', 1, false, 2000, 0);
    msg := msg || E'\n[50] FAIL ใส่ชื่อเว็บพนันในเลขห้องได้';
  exception when others then get stacked diagnostics h = pg_exception_hint;
    get stacked diagnostics e = message_text;
    msg := msg || case when h = 'spam' then format(E'\n[50] ใส่ชื่อเว็บพนันในเลขห้องไม่ได้ ✓ (hint %s ต้องเป็น spam)', h) else format(E'\n[50] FAIL ล้มด้วยเหตุผลอื่น (hint %s): %s', h, e) end; end;

  -- [51] รายงานรีวิว: เหตุผลผิด / "อื่นๆ" ไม่มีรายละเอียด ไม่ได้ · รายละเอียดยาวถูกตัดที่ 500 ตัว
  begin perform public.report_review(rid, 'bogus'); msg := msg || E'\n[51] FAIL ส่งเหตุผลรายงานรีวิวที่ไม่มีในรายการได้';
  exception when others then get stacked diagnostics e = message_text;
    msg := msg || case when e = 'เลือกเหตุผลก่อน' then E'\n[51] เหตุผลที่ไม่มีในรายการส่งไม่ได้ ✓' else E'\n[51] FAIL ล้มด้วยเหตุผลอื่น: ' || e end; end;
  begin perform public.report_review(rid, 'other', '   '); msg := msg || E'\n[51b] FAIL เลือก "อื่นๆ" โดยไม่มีรายละเอียดได้';
  exception when others then get stacked diagnostics e = message_text;
    msg := msg || case when e like 'เลือก "อื่นๆ" ต้องเขียนรายละเอียด%' then E'\n[51b] เลือก "อื่นๆ" ต้องมีรายละเอียด ✓' else E'\n[51b] FAIL ล้มด้วยเหตุผลอื่น: ' || e end; end;
  perform public.report_review(rid, 'spam', repeat('ก', 600));
  msg := msg || format(E'\n[51c] รายละเอียด 600 ตัวถูกตัดเหลือ %s ตัว (ต้องเป็น 500)', (select length(detail) from public.review_reports where review_id = rid and status = 'open'));
  execute 'reset role';

  -- [52] แจ้งเตือนแอดมินไม่ท่วม: รายงานเปิดอยู่แล้ว คนที่สองรายงานไม่แจ้งซ้ำ · ไม่มีรายละเอียดที่ผู้รายงานพิมพ์ในแจ้งเตือน
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.report_review(rid, 'abusive', 'qa-private-detail');
  execute 'reset role';
  msg := msg || format(E'\n[52] แจ้งเตือนรายงานรีวิวถึงแอดมิน %s รายการ (ต้องเป็น 2: รอบแรก [46] + รอบใหม่หลังยกเลิก ไม่นับคนที่สอง) · มีรายละเอียดผู้รายงานในแจ้งเตือน %s (ต้องเป็น 0)',
    (select count(*) from public.notifications where user_id = a and link = '/admin?tab=reviews'),
    (select count(*) from public.notifications where user_id = a and (body like '%qa-private-detail%' or title like '%qa-private-detail%' or body like '%กกกกก%')));

  -- [53] แอดมินซ่อนรีวิวจากรายงาน: รีวิวถูกซ่อน · ทุกรายงานที่เปิดอยู่เป็น actioned (ที่ยกเลิกไปแล้วคงเดิม) · มีบันทึกแอดมิน
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_resolve_review_reports(rid, 'hide', 'โฆษณาพนัน');
  begin perform public.admin_resolve_review_reports(rid, 'delete'); msg := msg || E'\n[53b] FAIL ส่งคำสั่งปิดเรื่องที่ไม่รู้จักได้';
  exception when others then get stacked diagnostics e = message_text;
    msg := msg || case when e = 'คำสั่งไม่ถูกต้อง' then E'\n[53b] คำสั่งปิดเรื่องที่ไม่รู้จักใช้ไม่ได้ ✓' else E'\n[53b] FAIL ล้มด้วยเหตุผลอื่น: ' || e end; end;
  execute 'reset role';
  msg := msg || format(E'\n[53] ซ่อนจากรายงาน: รีวิวซ่อน %s · สถานะรายงาน %s · บันทึกแอดมิน %s (ต้องเป็น true / actioned:2,dismissed:1 / 1)',
    (select hidden from public.reviews where id = rid),
    (select string_agg(x.status || ':' || x.cnt, ',' order by x.status) from (select status, count(*) cnt from public.review_reports where review_id = rid group by status) x),
    (select count(*) from public.admin_log where action = 'review_report_actioned' and target = rid::text));

  -- [54] รีวิวที่ซ่อนแล้วรายงานไม่ได้ · บัญชีที่ถูกระงับรายงานไม่ได้
  -- กฎ: รีวิวที่ซ่อนแล้วรายงานไม่ได้ · ใช้ q3 ที่ไม่เคยรายงาน rid (ไม่ให้ล้มเพราะกฎรายงานซ้ำ)
  --   เคสเทียบ: เปิดรีวิวคืนแล้ว q3 รายงานได้ → ต่างกันแค่ "รีวิวซ่อนอยู่"
  q3 := gen_random_uuid();
  insert into auth.users (id, email, aud, role) values (q3, 't-q3@example.test', 'authenticated', 'authenticated');
  execute format(as_user, q3); execute 'set local role authenticated';
  bad := '';
  begin perform public.report_review(rid, 'spam'); bad := bad || ' [รายงานรีวิวที่ซ่อนแล้วได้]';
  exception when others then get stacked diagnostics e = message_text;
    if e <> 'ไม่พบรีวิวนี้' then bad := bad || ' [ล้มด้วยเหตุผลอื่น: ' || e || ']'; end if; end;
  execute 'reset role';
  update public.reviews set hidden = false where id = rid;
  execute format(as_user, q3); execute 'set local role authenticated';
  begin perform public.report_review(rid, 'spam');
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [เคสเทียบหลังเปิดรีวิวคืนล้ม: ' || e || ']'; end;
  execute 'reset role';
  msg := msg || case when bad = '' then E'\n[54] รายงานรีวิวที่ซ่อนแล้วไม่ได้ (เปิดคืนแล้วรายงานได้) ✓' else E'\n[54] FAIL' || bad end;
  perform set_config('request.jwt.claims', '', true);
  delete from public.review_reports where reporter_id = q3;
  delete from auth.users where id = q3;
  update public.profiles set banned_at = now() where id = s2;
  delete from public.review_reports where review_id = rid and reporter_id = s2;
  execute format(as_user, s2); execute 'set local role authenticated';
  -- กฎ: บัญชีถูกระงับรายงานไม่ได้ (ลบรายงานเดิมของ s2 แล้ว รีวิวเปิดอยู่ จึงต่างจากเคสผ่านแค่ "ถูกระงับ")
  begin perform public.report_review(rid, 'spam'); msg := msg || E'\n[54b] FAIL บัญชีที่ถูกระงับรายงานรีวิวได้';
  exception when others then get stacked diagnostics e = message_text;
    msg := msg || case when e like 'บัญชีของคุณถูกระงับ%' then format(E'\n[54b] บัญชีที่ถูกระงับรายงานรีวิวไม่ได้ ✓ (%s)', e) else E'\n[54b] FAIL ล้มด้วยเหตุผลอื่น: ' || e end; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);   -- ล้างตัวตน s2 ก่อน ไม่งั้นตัวกันบัญชีถูกระงับจะบล็อกการปลดระงับ
  update public.profiles set banned_at = null where id = s2;

  -- [55] PDPA: ส่งออกข้อมูลผู้ใช้มีรายงานรีวิวที่ผู้ใช้ส่ง
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  msg := msg || format(E'\n[55] ส่งออกข้อมูลแอดมินเอง: review_reports_made %s รายการ (ต้องเป็น 1)', jsonb_array_length(public.admin_export_user(a) -> 'review_reports_made'));
  execute 'reset role';

  -- [56] ข้อความปกติในประกาศหอเพิ่มเติม (ทดสอบรอบ QA 2026-12-17) ต้องไม่โดนจับ
  execute format(as_user, s1); execute 'set local role authenticated';
  bad := '';
  foreach tx in array array['ห้องพักราคานักศึกษา ใกล้ตลาดน้อย', 'มีที่จอดรถ 20 คัน', 'รับฝากของได้', 'หวยออกวันที่ 16 ร้านค้าปิด',
    'ห้องละ 2,500 บาท/เดือน ค่าน้ำ 18 บาท/หน่วย', 'มีตู้ฝากถอนเงินสด หน้าหอ', 'ใกล้ 7-Eleven, Lotus, Big C', 'ห้อง 4 x 6 m. มีระเบียง',
    'ห้องดูบอล ส่วนกลาง', 'ห้องว่าง 3 ห้อง ชั้น 2 ห้อง 204 205 206', 'ฝากขายต่อสัญญา', 'ร้าน pg shop หน้าหอ', 'Wi-Fi 1000 Mbps ฟรี',
    'ห้องพักหญิงล้วน กล้อง CCTV 24 ชม.'] loop
    if public.contact_violation(tx) is not null or public.spam_violation(tx) is not null then
      bad := bad || ' [' || tx || ': ' || coalesce(public.contact_violation(tx), public.spam_violation(tx)) || ']'; end if;
  end loop;
  msg := msg || case when bad = '' then E'\n[56] ข้อความปกติเพิ่มอีก 14 แบบไม่โดนจับผิด ✓' else E'\n[56] FAIL จับผิด:' || bad end;

  -- [57] จับผิดข้ามคำ: การตัดเว้นวรรคระหว่างอักษรไทยทำให้ "บัตรเครดิต ฟรี..." กลายเป็น "เครดิตฟรี" (พบรอบ QA 2026-12-17 แก้แล้วใน 20261217000005)
  bad := '';
  foreach tx in array array['ชำระด้วยบัตรเครดิต ฟรีค่าธรรมเนียม', 'รับบัตรเครดิต ฟรี Wi-Fi ทุกห้อง'] loop
    if public.contact_violation(tx) is not null or public.spam_violation(tx) is not null then bad := bad || ' [' || tx || ']'; end if;
  end loop;
  msg := msg || case when bad = '' then E'\n[57] ประกาศที่เขียน "บัตรเครดิต ฟรี..." ไม่โดนจับผิด ✓' else E'\n[57] FAIL จับผิด:' || bad end;

  -- [58] หลบด้วยเว้นวรรคแบบไม่ตัดบรรทัด (U+00A0 / U+202F ที่ได้จากการคัดลอกวาง) · แยกคำ "ufa bet" · อักษรคณิตศาสตร์/วงกลม (พบรอบ QA 2026-12-17 แก้แล้วใน 20261217000004/05)
  bad := '';
  foreach tx in array array[E'0\u00a081\u00a0234\u00a05678', E'0\u202f81\u202f234\u202f5678', E'ส\u00a0ล็อต', E'u\u00a0f\u00a0a\u00a0b\u00a0e\u00a0t',
    'ufa bet 168', 'UFA-BET', 'sbo bet', 'joker 123', '𝐮𝐟𝐚𝐛𝐞𝐭', 'ⓤⓕⓐⓑⓔⓣ'] loop
    if public.contact_violation(tx) is null and public.spam_violation(tx) is null then bad := bad || ' [' || tx || ']'; end if;
  end loop;
  msg := msg || case when bad = '' then E'\n[58] สะกดหลบแบบเว้นวรรคพิเศษ/แยกคำ/อักษรพิเศษ 10 แบบโดนจับครบ ✓' else E'\n[58] FAIL หลุด:' || bad end;

  -- [59] ตัวคั่นเบอร์/ลิงก์/คำต้องห้ามแบบอื่น (รอบแก้ QA + security 2026-12-17) ต้องโดนจับ
  bad := '';
  foreach tx in array array['08,1234,5678', '08:1234:5678', '08;1234;5678', E'08\u20131234\u20135678', E'08\u20141234\u20145678',
    '08😀1234😀5678', '08    1234    5678', '043,123,456', '0😀8😀1😀2😀3😀4😀5😀6😀7😀8', E'x99slot\u00a0.\u00a0com', 'x99slot,com', 'x99slot•com',
    'ufa_bet', 'ส,ล็,อ,ต', 'บา''คา''ร่า', 'ส🎰ล็อต', 'ufab3t', 'c4sino', 'casin0', 'PGSL0T', '168ufabet', 'myufabet',
    'แจกเครดิตฟรี 100', E'uf\u0430bet', 'ทาง line ได้ครับ'] loop
    if public.contact_violation(tx) is null and public.spam_violation(tx) is null then bad := bad || ' [' || tx || ']'; end if;
  end loop;
  msg := msg || case when bad = '' then E'\n[59] ตัวคั่นเบอร์/ลิงก์/คำต้องห้ามแบบอื่น 25 แบบโดนจับครบ ✓' else E'\n[59] FAIL หลุด:' || bad end;
  -- [60] ข้อความปกติที่ใกล้เคียงตัวคั่นใหม่ ต้องไม่โดนจับ
  bad := '';
  foreach tx in array array['ค่าเช่า 3,500 บาท', 'เปิด 08:00–20:00 น.', 'ห้อง 204, 205, 206 ว่าง', 'ห้อง 01, 02, 03 ชั้นล่าง', 'ย้ายเข้า 01/12/2569',
    'ราคา 2,500-3,500 บาท', 'สล็อตจอดรถมอเตอร์ไซค์ 30 คัน', 'มี slot ที่จอดรถ', 'จอง time slot ล่วงหน้า', 'ราคา 3500, net', 'wifi, net 1 Gbps',
    'ชำระผ่านบัตรเครดิตได้ ฟรีค่าธรรมเนียม', 'ค่าไฟ 7 บาท, ค่าน้ำ 18 บาท', 'ห้องน้ำในตัว ทำความสะอาดทุกวัน', 'เวลา 08.30 - 16.30 น.'] loop
    if public.contact_violation(tx) is not null or public.spam_violation(tx) is not null then
      bad := bad || ' [' || tx || ': ' || coalesce(public.contact_violation(tx), public.spam_violation(tx)) || ']'; end if;
  end loop;
  msg := msg || case when bad = '' then E'\n[60] ข้อความปกติใกล้เคียงตัวคั่นใหม่ 15 แบบไม่โดนจับผิด ✓' else E'\n[60] FAIL จับผิด:' || bad end;
  execute 'reset role';

  -- [61–64] ข้อความช่วยเหลือ → แจ้งเตือนแอดมิน (20261217000007) · ใช้ผู้ใช้ใหม่ q3 ที่ยังไม่มีห้องแชต
  perform set_config('request.jwt.claims', '', true);
  q3 := gen_random_uuid();
  insert into auth.users (id, email, aud, role) values (q3, 't-q3s@example.test', 'authenticated', 'authenticated');
  update public.profiles set nickname = 'น้องแชต' where id = q3;
  nmark := coalesce((select max(id) from public.notifications), 0);
  -- [61] กฎ: แจ้งแอดมินครั้งเดียวต่อรอบที่ยังไม่อ่าน (ลบเงื่อนไข exists → ได้ 2 · ลบการแจ้งแอดมิน → ได้ 0)
  execute format(as_user, q3); execute 'set local role authenticated';
  insert into public.support_messages (user_id, body) values (q3, 'ขอเลขบัญชี 123-4-56789-0 qa-support-secret');
  insert into public.support_messages (user_id, body) values (q3, 'ข้อความที่สองติดกัน');
  execute 'reset role';
  select count(*) into n from public.notifications where id > nmark and user_id = a and link = '/admin?tab=support';
  bad := case when exists (select 1 from public.notifications where id > nmark and (body like '%qa-support-secret%' or body like '%123-4-56789-0%'))
    then ' [แจ้งเตือนมีเนื้อหาข้อความผู้ใช้]' else '' end;
  msg := msg || case when n = 1 and bad = '' then format(E'\n[61] ผู้ใช้ส่ง 2 ข้อความติดกัน แอดมินได้แจ้งเตือน 1 รายการ ไม่มีเนื้อหาข้อความ ✓ (%s)',
      (select body from public.notifications where id > nmark and user_id = a and link = '/admin?tab=support' limit 1))
    else format(E'\n[61] FAIL แอดมินได้แจ้งเตือน %s รายการ (ต้องเป็น 1)%s', n, bad) end;
  -- [62] กฎ: ข้อความจากแอดมินแจ้งผู้ใช้เหมือนเดิม และไม่สร้างแจ้งเตือนให้แอดมิน
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  perform public.admin_reply_support(q3, 'ทีมงานตอบแล้วครับ');
  execute 'reset role';
  select format(' ผู้ใช้ได้ %s (ต้อง 1) · แอดมินได้เพิ่ม %s (ต้อง 0) · ค้างอ่าน %s (ต้อง 0)', x.u, x.ad, x.un),
         case when x.u = 1 and x.ad = 0 and x.un = 0 then '' else 'x' end into tx, bad
  from (select
    (select count(*) from public.notifications where id > nmark and user_id = q3 and kind = 'admin' and title = 'ข้อความจากทีมงาน'
       and body = 'ทีมงานตอบแล้วครับ' and link = '/support') u,
    (select count(*) from public.notifications where id > nmark and user_id = a and link = '/admin?tab=support') - n ad,
    (select count(*) from public.support_messages where user_id = q3 and not from_admin and not read_by_admin) un) x;
  msg := msg || case when bad = '' then E'\n[62] แอดมินตอบ: ผู้ใช้ได้แจ้งเตือนเหมือนเดิม แอดมินไม่ได้แจ้งเตือนจากข้อความของทีมงาน ✓'
    else E'\n[62] FAIL' || tx end;
  -- [63] กฎ: หลังแอดมินอ่าน/ตอบแล้ว ข้อความใหม่ของผู้ใช้เริ่มรอบใหม่ → แจ้งอีก 1
  execute format(as_user, q3); execute 'set local role authenticated';
  insert into public.support_messages (user_id, body) values (q3, 'ถามต่ออีกเรื่อง');
  execute 'reset role';
  select count(*) into n from public.notifications where id > nmark and user_id = a and link = '/admin?tab=support';
  msg := msg || case when n = 2 then E'\n[63] แอดมินตอบแล้วผู้ใช้ส่งใหม่ แอดมินได้แจ้งเตือนรอบใหม่ (รวม 2) ✓'
    else format(E'\n[63] FAIL แอดมินได้แจ้งเตือนรวม %s รายการ (ต้องเป็น 2)', n) end;
  -- [64] กฎ: แอดมินทดสอบส่งในฐานะผู้ใช้ ไม่แจ้งตัวเอง (ห้องแชตของแอดมินไม่มีข้อความค้างอ่าน จึงต่างกันแค่ "ผู้ส่งเป็นแอดมินเอง")
  delete from public.support_messages where user_id = a and not from_admin;
  execute format(as_user, a); execute 'set local role authenticated';
  insert into public.support_messages (user_id, body) values (a, 'แอดมินลองส่งเอง');
  execute 'reset role';
  select count(*) into i from public.notifications where id > nmark and user_id = a and link = '/admin?tab=support';
  msg := msg || case when i = n then E'\n[64] แอดมินส่งข้อความช่วยเหลือเอง ไม่ได้แจ้งเตือนตัวเอง ✓'
    else format(E'\n[64] FAIL แอดมินได้แจ้งเตือนตัวเอง %s รายการ', i - n) end;
  perform set_config('request.jwt.claims', '', true);

  -- [65] policy ของ support_messages กันการปลอม (ตัวแจ้งเตือนแอดมินอาศัย read_by_admin/from_admin)
  --   เคสเทียบ: q3 ส่ง (user_id=q3, body) ผ่าน · แต่ละเคสปลอมต่างจากเคสเทียบแค่ 1 คอลัมน์ และต้องโดนปฏิเสธด้วย RLS (42501) เท่านั้น
  --   q3 ส่งเองแล้ว 3 รายการจาก [61]/[63] + เคสเทียบ 1 = 4 จึงไม่ชนเพดาน 30/วัน (ห้องมีคำตอบแอดมินจาก [62] อีก 1 → รวม 5)
  --   เก็บลายนิ้วมือห้อง q3 ก่อนเริ่ม เพื่อยืนยันว่า update/delete ไม่เปลี่ยนแถวเดิมจริง
  select md5(string_agg(concat_ws('|', id, from_admin, admin_id, read_by_admin, body), ',' order by id)) into h from public.support_messages where user_id = q3;
  insert into public.support_messages (user_id, body) values (s1, 'ห้องแชตของ s1');   -- ห้องของผู้ใช้อื่นที่มีข้อมูลจริง
  bad := '';
  execute format(as_user, q3); execute 'set local role authenticated';
  begin insert into public.support_messages (user_id, body) values (q3, 'เคสเทียบ');
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [เคสเทียบล้ม: ' || e || ']'; end;
  begin insert into public.support_messages (user_id, body, from_admin) values (q3, 'ปลอม', true); bad := bad || ' [ส่ง from_admin=true ได้]';
  exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [from_admin ล้มด้วยเหตุอื่น ' || e || ']'; end if; end;
  begin insert into public.support_messages (user_id, body, read_by_admin) values (q3, 'ปลอม', true); bad := bad || ' [ส่ง read_by_admin=true ได้]';
  exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [read_by_admin ล้มด้วยเหตุอื่น ' || e || ']'; end if; end;
  begin insert into public.support_messages (user_id, body, admin_id) values (q3, 'ปลอม', a); bad := bad || ' [ส่ง admin_id=แอดมิน ได้]';
  exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [admin_id ล้มด้วยเหตุอื่น ' || e || ']'; end if; end;
  begin insert into public.support_messages (user_id, body) values (s1, 'ปลอม'); bad := bad || ' [ส่งในนามผู้ใช้อื่นได้]';
  exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [user_id ล้มด้วยเหตุอื่น ' || e || ']'; end if; end;
  -- update/delete แถวของตัวเอง → ไม่มีสิทธิ์ (42501)
  begin update public.support_messages set read_by_admin = true, from_admin = true where user_id = q3; bad := bad || ' [แก้แถวตัวเองได้]';
  exception when insufficient_privilege then null; end;
  begin delete from public.support_messages where user_id = q3; bad := bad || ' [ลบแถวตัวเองได้]';
  exception when insufficient_privilege then null; end;
  -- select ห้องของผู้ใช้อื่น → 0 แถว (เทียบ: ห้องตัวเองเห็น)
  select count(*) into i from public.support_messages where user_id = s1;
  if i <> 0 then bad := bad || format(' [เห็นห้องผู้ใช้อื่น %s แถว]', i); end if;
  select count(*) into i from public.support_messages where user_id = q3;
  if i = 0 then bad := bad || ' [เคสเทียบ: มองไม่เห็นห้องตัวเอง]'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  select count(*) into i from public.support_messages where user_id = q3;
  if i <> 5 then bad := bad || format(' [ห้อง q3 มี %s แถว (ต้อง 5)]', i); end if;
  if h is distinct from (select md5(string_agg(concat_ws('|', id, from_admin, admin_id, read_by_admin, body), ',' order by id))
      from public.support_messages where user_id = q3 and body <> 'เคสเทียบ') then bad := bad || ' [แถวเดิมในห้อง q3 ถูกแก้/ลบ]'; end if;
  if not exists (select 1 from public.support_messages where user_id = q3 and body = 'เคสเทียบ' and not from_admin and not read_by_admin and admin_id is null)
    then bad := bad || ' [เคสเทียบถูกแก้หรือหาย]'; end if;
  if exists (select 1 from public.support_messages where body = 'ปลอม') then bad := bad || ' [มีแถวปลอมหลุดเข้าไป]'; end if;
  msg := msg || case when bad = '' then E'\n[65] support_messages: ปลอม from_admin/read_by_admin/admin_id/user_id ไม่ได้ · แก้/ลบแถวตัวเองไม่ได้ · ไม่เห็นห้องคนอื่น ✓'
    else E'\n[65] FAIL' || bad end;

  -- [66] admin_mark_support_read (20261217000008): แอดมินเปิดอ่านห้องแชต = อ่านแล้ว
  --   สถานะก่อนเริ่ม (จาก [61]–[65]): ห้อง q3 มีข้อความผู้ใช้ค้างอ่าน 2 ('ถามต่ออีกเรื่อง', 'เคสเทียบ') · ห้อง s1 ค้างอ่าน 1
  --   เพิ่มข้อความระบบ from_admin ที่ read_by_admin = false ในห้อง q3 เพื่อพิสูจน์ว่าฟังก์ชันไม่แตะข้อความทีมงาน
  perform set_config('request.jwt.claims', '', true);
  insert into public.support_messages (user_id, from_admin, body, read_by_admin) values (q3, true, 'ข้อความระบบ qa66', false);
  bad := '';
  if (select count(*) from public.support_messages where user_id = q3 and not from_admin and not read_by_admin) <> 2
    then bad := bad || ' [สถานะตั้งต้นห้อง q3 ไม่ใช่ค้างอ่าน 2]'; end if;
  select count(*) into i from public.support_messages where user_id = s1 and not from_admin and not read_by_admin;
  if i = 0 then bad := bad || ' [สถานะตั้งต้นห้อง s1 ไม่มีค้างอ่าน]'; end if;
  -- ผู้ใช้ทั่วไป → ต้องโดนการตรวจ is_admin (ข้อความแอดมิน) ไม่ใช่ล้มเพราะไม่มีสิทธิ์เรียก
  execute format(as_user, s1); execute 'set local role authenticated';
  begin perform public.admin_mark_support_read(q3, 9223372036854775807); bad := bad || ' [ผู้ใช้ทั่วไปเรียกได้]';
  exception when others then get stacked diagnostics e = message_text;
    if e <> 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)' then bad := bad || ' [ผู้ใช้ทั่วไปล้มด้วยเหตุอื่น: ' || e || ']'; end if; end;
  execute 'reset role';
  -- anon → ต้องถูกปฏิเสธที่สิทธิ์ execute (42501) ก่อนถึงตัวฟังก์ชัน
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  begin perform public.admin_mark_support_read(q3, 9223372036854775807); bad := bad || ' [anon เรียกได้]';
  exception when others then get stacked diagnostics e = returned_sqlstate;
    if e <> '42501' then bad := bad || ' [anon ล้มด้วยเหตุอื่น ' || e || ' ไม่ใช่ไม่มีสิทธิ์ execute]'; end if; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if (select count(*) from public.support_messages where user_id = q3 and not from_admin and not read_by_admin) <> 2
    then bad := bad || ' [ผู้ใช้/anon ทำให้ห้อง q3 ถูกอ่าน]'; end if;
  -- ขอบบน p_upto: ข้อความผู้ใช้ค้างอ่าน 2 ข้อความในห้อง q3 → m1 (แรก) < m2 (ถัดไป = "มาถึงหลังจอโหลด")
  select min(id), max(id) into m1, m2 from public.support_messages where user_id = q3 and not from_admin and not read_by_admin;
  if m1 is null or m1 >= m2 then bad := bad || ' [หาข้อความค้างอ่าน 2 ข้อความในห้อง q3 ไม่ได้]'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  -- p_upto null → ไม่แตะอะไร คืน 0
  n := public.admin_mark_support_read(q3, null);
  if n <> 0 then bad := bad || format(' [p_upto null คืน %s (ต้อง 0)]', n); end if;
  if (select t.unread from public.admin_support_threads() t where t.user_id = q3) is distinct from 2::bigint
    then bad := bad || ' [p_upto null ทำให้ห้อง q3 ถูกอ่าน]'; end if;
  -- p_upto = m1 → คืน 1 · m1 อ่านแล้ว · m2 (id > p_upto) ยังไม่อ่าน
  n := public.admin_mark_support_read(q3, m1);
  if n <> 1 then bad := bad || format(' [p_upto = ข้อความแรก คืน %s (ต้อง 1)]', n); end if;
  if (select t.unread from public.admin_support_threads() t where t.user_id = q3) is distinct from 1::bigint
    then bad := bad || ' [p_upto = ข้อความแรก ห้อง q3 ไม่เหลือค้างอ่าน 1]'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if not (select read_by_admin from public.support_messages where id = m1) then bad := bad || ' [ข้อความแรกยังไม่ถูกอ่าน]'; end if;
  if (select read_by_admin from public.support_messages where id = m2) then bad := bad || ' [ข้อความ id > p_upto ถูกนับว่าอ่านแล้ว]'; end if;
  -- แอดมินเห็นข้อความถัดไปแล้ว (p_upto = m2) → คืน 1 · ห้อง q3 ค้างอ่าน 0 · ห้อง s1 คงเดิม · เรียกซ้ำคืน 0
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  n := public.admin_mark_support_read(q3, m2);
  if n <> 1 then bad := bad || format(' [p_upto = ข้อความถัดไป คืน %s (ต้อง 1)]', n); end if;
  if (select t.unread from public.admin_support_threads() t where t.user_id = q3) is distinct from 0
    then bad := bad || ' [admin_support_threads ห้อง q3 ยังค้างอ่าน]'; end if;
  if (select t.unread from public.admin_support_threads() t where t.user_id = s1) is distinct from i::bigint
    then bad := bad || ' [ห้อง s1 ถูกกระทบ]'; end if;
  n := public.admin_mark_support_read(q3, m2);
  if n <> 0 then bad := bad || format(' [เรียกซ้ำคืน %s (ต้อง 0)]', n); end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if (select read_by_admin from public.support_messages where user_id = q3 and body = 'ข้อความระบบ qa66') then bad := bad || ' [ข้อความ from_admin ถูกตั้งเป็นอ่านแล้ว]'; end if;
  if (select count(*) from public.support_messages where user_id = s1 and not from_admin and not read_by_admin) <> i
    then bad := bad || ' [แถวห้อง s1 ถูกแก้]'; end if;
  -- หลังแอดมินอ่าน ผู้ใช้ส่งใหม่ → แอดมินได้แจ้งเตือนรอบใหม่ 1 รายการ (ห้องไม่มีค้างอ่าน notif_on_support จึงแจ้ง)
  nmark := coalesce((select max(id) from public.notifications), 0);
  execute format(as_user, q3); execute 'set local role authenticated';
  insert into public.support_messages (user_id, body) values (q3, 'ถามใหม่หลังแอดมินอ่าน');
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.notifications where id > nmark and user_id = a and link = '/admin?tab=support';
  if n <> 1 then bad := bad || format(' [ส่งใหม่หลังอ่าน แอดมินได้แจ้งเตือน %s (ต้อง 1)]', n); end if;
  msg := msg || case when bad = '' then E'\n[66] admin_mark_support_read: ผู้ใช้/anon เรียกไม่ได้ · p_upto null คืน 0 · อ่านถึงข้อความแรกคืน 1 ข้อความ id > p_upto ยังไม่อ่าน · อ่านถึงข้อความถัดไปห้องนั้นค้างอ่าน 0 ห้องอื่นไม่กระทบ · ไม่แตะข้อความทีมงาน · เรียกซ้ำคืน 0 · ส่งใหม่หลังอ่านแจ้งแอดมิน 1 ✓'
    else E'\n[66] FAIL' || bad end;

  -- [67] ประเภทประกาศ (20261218000001): บ้านเช่าลงได้เหมือนหอให้เช่า · ค่าแปลกโดนปฏิเสธ · ขายต่อสัญญายังต้องมีวันสิ้นสุด + ความยินยอม
  --   ทุกเคสใช้ข้อมูลชุดเดียวกับเคสที่ผ่าน ต่างกันแค่ 1 อย่าง และตรวจชื่อ constraint ที่ทำให้ล้ม (กันผ่านเพราะชนกฎอื่น)
  declare hp bigint; hr1 bigint; hr2 bigint; hs uuid := gen_random_uuid(); hreq public.requests; exp_fee int; d jsonb; sp1 bigint; sp2 bigint; spr public.service_partners;
  begin
    bad := '';
    execute format(as_user, o); execute 'set local role authenticated';
    -- เคสที่ผ่าน: บ้านเช่า ไม่มี contract_end / dorm_consent · 1 ประกาศมีได้หลายหลัง
    begin
      insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
        values (o, 'house', 'mu', 'ขามเรียง', 'บ้านเช่าทดสอบ', 'x', 18, 7) returning id into hp;
      insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (hp, 'A1', 1, true, 4500, 4500) returning id into hr1;
      insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (hp, 'A2', 1, true, 5000, 5000) returning id into hr2;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [บ้านเช่าลงไม่ได้: ' || e || ']'; end;
    -- kind ค่าแปลก: ใส่ contract_end + dorm_consent ให้ด้วย ไม่งั้นจะชน posts_check ก่อน (ต่างจากเคสขายต่อสัญญาที่ผ่านแค่ kind)
    begin
      insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, contract_end, dorm_consent)
        values (o, 'condo', 'mu', 'ขามเรียง', 'หอขายต่อ 2', 'x', 18, 7, current_date + 90, true);
      bad := bad || ' [kind=condo ลงได้]';
    exception when others then get stacked diagnostics e = constraint_name;
      if e <> 'posts_kind_check' then bad := bad || ' [kind=condo ล้มด้วยเหตุอื่น: ' || coalesce(e, '-') || ']'; end if; end;
    -- ขายต่อสัญญา: เคสที่ผ่าน (มีทั้งสองอย่าง) · ขาด contract_end อย่างเดียว · ไม่ยินยอมอย่างเดียว
    begin
      insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, contract_end, dorm_consent)
        values (o, 'resale', 'mu', 'ขามเรียง', 'หอขายต่อ 2', 'x', 18, 7, current_date + 90, true);
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ขายต่อสัญญาครบเงื่อนไขลงไม่ได้: ' || e || ']'; end;
    begin
      insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, contract_end, dorm_consent)
        values (o, 'resale', 'mu', 'ขามเรียง', 'หอขายต่อ 2', 'x', 18, 7, null, true);
      bad := bad || ' [ขายต่อสัญญาไม่มีวันสิ้นสุดสัญญาลงได้]';
    exception when others then get stacked diagnostics e = constraint_name;
      if e <> 'posts_check' then bad := bad || ' [resale ไม่มี contract_end ล้มด้วยเหตุอื่น: ' || coalesce(e, '-') || ']'; end if; end;
    begin
      insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, contract_end, dorm_consent)
        values (o, 'resale', 'mu', 'ขามเรียง', 'หอขายต่อ 2', 'x', 18, 7, current_date + 90, false);
      bad := bad || ' [ขายต่อสัญญาไม่มีความยินยอมจากหอลงได้]';
    exception when others then get stacked diagnostics e = constraint_name;
      if e <> 'posts_check' then bad := bad || ' [resale ไม่ยินยอม ล้มด้วยเหตุอื่น: ' || coalesce(e, '-') || ']'; end if; end;
    -- เปลี่ยนประกาศหอให้เช่าเป็นบ้านเช่าเองไม่ได้ (kind ล็อกหลังลงประกาศ)
    begin update public.posts set kind = 'house' where id = pid; bad := bad || ' [เจ้าของเปลี่ยน kind เองได้]';
    exception when others then get stacked diagnostics e = message_text;
      if e <> 'แก้ไขสถานะประกาศได้ผ่านปุ่มในหน้าจัดการประกาศเท่านั้น' then bad := bad || ' [เปลี่ยน kind ล้มด้วยเหตุอื่น: ' || e || ']'; end if; end;
    execute 'reset role';
    msg := msg || case when bad = '' then E'\n[67] บ้านเช่าลงได้ไม่ต้องมีสัญญา หลายหลังต่อประกาศ · kind แปลกชน posts_kind_check · ขายต่อสัญญาขาดวันสิ้นสุด/ความยินยอมชน posts_check · เปลี่ยน kind เองไม่ได้ ✓'
      else E'\n[67] FAIL' || bad end;

    -- [68] จองบ้านเช่า: ค่าจองคิดจากเงินประกันอย่างเดียว (20261219000006) · ภาพรวมแอดมินนับบ้านเช่า
    bad := '';
    insert into auth.users (id, email, aud, role) values (hs, 't-house@example.test', 'authenticated', 'authenticated');
    select greatest(round(4500 * booking_rate), 1) into exp_fee from public.app_settings limit 1;
    execute format(as_user, hs); execute 'set local role authenticated';
    begin hreq := public.create_request(hr1, 'เจ', '0866666666', 'jay');
      if hreq.student_fee is distinct from exp_fee or hreq.status <> 'stpay' then
        bad := bad || format(' [ค่าจองบ้านเช่า %s สถานะ %s (ต้อง %s / stpay)]', hreq.student_fee, hreq.status, exp_fee); end if;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [จองบ้านเช่าไม่ได้: ' || e || ']'; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    d := public.admin_dashboard(30);
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if (d #>> '{posts,active_house}')::int is distinct from (select count(*)::int from public.posts where kind = 'house' and status = 'active' and not admin_hidden)
       or (d #>> '{posts,active_house}')::int < 1 then bad := bad || format(' [active_house = %s]', d #>> '{posts,active_house}'); end if;
    if (d #>> '{rooms,avg_rent}')::numeric is distinct from (select round(avg(r.month_price)) from public.rooms r join public.posts p on p.id = r.post_id
          where p.kind in ('rent', 'house') and p.status = 'active' and not p.admin_hidden and r.status = 'available')
      then bad := bad || format(' [avg_rent = %s ไม่รวมบ้านเช่า]', d #>> '{rooms,avg_rent}'); end if;
    msg := msg || case when bad = '' then format(E'\n[68] จองบ้านเช่า ค่าจอง %s บาท (= booking_rate ปัจจุบัน %s%% ของเงินประกัน 4,500 · ตั้งไว้ 5%% ใน [22]) · admin_dashboard นับ active_house = %s และ avg_rent รวมบ้านเช่า ✓',
        exp_fee, (select round(booking_rate * 100, 2) from public.app_settings limit 1), d #>> '{posts,active_house}') else E'\n[68] FAIL' || bad end;

    -- [69] service_partners (20261218000002): ทุกคนเห็นเฉพาะ active · เขียนตรงตารางไม่ได้ ต้องผ่าน RPC แอดมิน
    bad := '';
    update public.app_settings set partner_signup_open = true, partner_services_closed = '{}', partner_zones_closed = '{}';
    -- พาร์ทเนอร์ที่เปิดแสดงได้ต้องสมัครเองจากบัญชีที่ยืนยันตัวตนแล้ว (20261220000005) → o สมัคร แอดมินอนุมัติ
    execute format(as_user, o); execute 'set local role authenticated';
    sp1 := public.apply_service_partner('move', ' ย้ายไวทดสอบ ', null, 'เริ่ม 500 บาท', array[' ขามเรียง', 'ขามเรียง', '', 'ในเมือง'], '081-234 5678', null, true);
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    perform public.admin_review_service_partner(sp1, 'approve', null);
    execute 'reset role';
    select * into spr from public.service_partners where id = sp1;
    execute 'set local role authenticated';
    if cardinality(spr.zones) <> 2 or spr.name <> 'ย้ายไวทดสอบ' then bad := bad || format(' [ตัดช่องว่าง/ค่าซ้ำไม่ถูก: %s / %s]', spr.name, spr.zones); end if;
    sp2 := (public.admin_save_service_partner(null, 'clean', 'ซ่อนไว้ทดสอบ', null, null, array['ขามเรียง'], null, '@hidden.test', 100, false)).id;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    if not exists (select 1 from public.service_partners where id = sp1) then bad := bad || ' [anon ไม่เห็นพาร์ทเนอร์ที่เปิดแสดง]'; end if;
    if exists (select 1 from public.service_partners where id = sp2) then bad := bad || ' [anon เห็นพาร์ทเนอร์ที่ปิดแสดง]'; end if;
    -- สิทธิ์รายคอลัมน์: คอลัมน์ที่หน้าเว็บใช้ (lib/public-cache.ts) อ่านได้ · consent_by / select * ได้ 42501 (ต่างกันแค่คอลัมน์ที่ขอ)
    begin perform id, service, name, detail, price_text, zones, phone, line_id, sort, active, consent_at from public.service_partners where id = sp1;
      if not found then bad := bad || ' [anon อ่านคอลัมน์สาธารณะของ sp1 ไม่ได้]'; end if;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [anon อ่านคอลัมน์สาธารณะไม่ได้: ' || e || ']'; end;
    begin perform consent_by from public.service_partners where id = sp1; bad := bad || ' [anon อ่าน consent_by ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [anon consent_by ล้มด้วย ' || e || ']'; end if; end;
    begin perform * from public.service_partners where id = sp1; bad := bad || ' [anon select * ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [anon select * ล้มด้วย ' || e || ']'; end if; end;
    begin insert into public.service_partners (service, name, zones, phone) values ('move', 'anon ปลอม', '{ขามเรียง}', '0811111111'); bad := bad || ' [anon insert ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [anon insert ล้มด้วย ' || e || ']'; end if; end;
    execute 'reset role';
    execute format(as_user, s1); execute 'set local role authenticated';
    if exists (select 1 from public.service_partners where id = sp2) then bad := bad || ' [ผู้ใช้ทั่วไปเห็นพาร์ทเนอร์ที่ปิดแสดง]'; end if;
    begin perform consent_by from public.service_partners where id = sp1; bad := bad || ' [ผู้ใช้ทั่วไปอ่าน consent_by ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [ผู้ใช้ consent_by ล้มด้วย ' || e || ']'; end if; end;
    begin insert into public.service_partners (service, name, zones, phone) values ('move', 'ปลอม', '{ขามเรียง}', '0811111111'); bad := bad || ' [ผู้ใช้ทั่วไป insert ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [insert ล้มด้วย ' || e || ']'; end if; end;
    begin update public.service_partners set phone = '0899999999' where id = sp1;
      get diagnostics n = row_count; if n > 0 then bad := bad || ' [ผู้ใช้ทั่วไป update ได้]'; end if;
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [update ล้มด้วย ' || e || ']'; end if; end;
    begin delete from public.service_partners where id = sp1;
      get diagnostics n = row_count; if n > 0 then bad := bad || ' [ผู้ใช้ทั่วไป delete ได้]'; end if;
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [delete ล้มด้วย ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if (select phone from public.service_partners where id = sp1) <> '081-234 5678' then bad := bad || ' [เบอร์ถูกแก้]'; end if;
    msg := msg || case when bad = '' then E'\n[69] service_partners: anon/ผู้ใช้เห็นเฉพาะ active · อ่านคอลัมน์สาธารณะได้ consent_by/select * ไม่ได้ · insert/update/delete ตรงตารางไม่ได้ · RPC ตัดช่องว่างและโซนซ้ำ ✓'
      else E'\n[69] FAIL' || bad end;

    -- [70] admin_save_service_partner / admin_delete_service_partner: เฉพาะแอดมิน + ตรวจข้อมูล
    --   ทุกเคสใช้ข้อมูลชุดเดียวกับเคสที่ผ่าน (move, 'พาร์ทเนอร์ทดสอบ', {ขามเรียง}, เบอร์ 0812345678) ต่างกันแค่ 1 อย่าง และตรวจข้อความ error ตรงตัว
    bad := '';
    execute format(as_user, s1); execute 'set local role authenticated';
    begin perform public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, true); bad := bad || ' [ผู้ใช้ทั่วไปเพิ่มพาร์ทเนอร์ได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)' then bad := bad || ' [ผู้ใช้ทั่วไปล้มด้วย: ' || e || ']'; end if; end;
    begin perform public.admin_save_service_partner(sp1, 'move', 'แก้โดยผู้ใช้', null, null, array['ขามเรียง'], '0812345678', null, 100, true, true); bad := bad || ' [ผู้ใช้ทั่วไปแก้พาร์ทเนอร์ได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)' then bad := bad || ' [ผู้ใช้ทั่วไปแก้ ล้มด้วย: ' || e || ']'; end if; end;
    begin perform public.admin_delete_service_partner(sp1); bad := bad || ' [ผู้ใช้ทั่วไปลบพาร์ทเนอร์ได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)' then bad := bad || ' [ผู้ใช้ทั่วไปลบ ล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    -- แอดมินที่ยังไม่ยืนยัน 2 ชั้น (aal1) ต่างจากแอดมินจริงแค่ aal
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    execute 'set local role authenticated';
    begin perform public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, true); bad := bad || ' [แอดมิน aal1 เพิ่มพาร์ทเนอร์ได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)' then bad := bad || ' [aal1 ล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    begin perform public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, true); bad := bad || ' [anon เรียกได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [anon ล้มด้วย ' || e || ' ไม่ใช่ไม่มีสิทธิ์ execute]'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    select count(*) into i from public.service_partners;
    -- เคสที่ผ่าน (เทียบ) · แอดมินเพิ่มเองได้แต่ยังไม่เปิดแสดง เพราะไม่มีบัญชีที่ยืนยันตัวตน (เคสอื่นข้างล่างถูกปฏิเสธก่อนถึงกฎนี้)
    begin perform public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, false, true);
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [เคสเทียบไม่ผ่าน: ' || e || ']'; end;
    begin perform public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, true);
      bad := bad || ' [เปิดแสดงโดยไม่มีบัญชีที่ยืนยันตัวตนได้]';
    exception when others then get stacked diagnostics e = message_text;
      if e <> 'เปิดแสดงได้เฉพาะพาร์ทเนอร์ที่สมัครผ่านหน้าเว็บและยืนยันตัวตนผ่านแล้ว' then bad := bad || ' [ไม่มีบัญชี ล้มด้วยเหตุอื่น: ' || e || ']'; end if; end;
    foreach tx in array array['zones_empty', 'zones_blank', 'zones_null', 'no_contact', 'blank_contact', 'service_null', 'no_consent', 'phone_dashes', 'bad_phone'] loop
      begin
        perform case tx
          when 'zones_empty' then public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, '{}'::text[], '0812345678', null, 100, true, true)
          when 'zones_blank' then public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['  ', ''], '0812345678', null, 100, true, true)
          when 'zones_null' then public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, null, '0812345678', null, 100, true, true)
          when 'no_contact' then public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], null, null, 100, true, true)
          when 'blank_contact' then public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '  ', '')
          when 'service_null' then public.admin_save_service_partner(null, null, 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, true)
          when 'no_consent' then public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, false)
          when 'phone_dashes' then public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '------', null, 100, true, true)
          else public.admin_save_service_partner(null, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '08-abc', null, 100, true, true) end;
        bad := bad || ' [' || tx || ' ผ่านได้]';
      exception when others then get stacked diagnostics e = message_text;
        h := case when tx like 'zones%' then 'เลือกโซนที่ให้บริการอย่างน้อย 1 โซน'
                  when tx like '%contact' then 'ใส่เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง'
                  when tx = 'service_null' then 'เลือกประเภทบริการ'
                  when tx = 'no_consent' then 'ต้องได้รับความยินยอมจากพาร์ทเนอร์ก่อนแสดงเบอร์/LINE บนเว็บ'
                  else 'เบอร์โทรไม่ถูกต้อง' end;
        if e <> h then bad := bad || ' [' || tx || ' ล้มด้วยเหตุอื่น: ' || e || ']'; end if;
      end;
    end loop;
    if (select count(*) from public.service_partners) <> i + 1 then bad := bad || ' [จำนวนแถวไม่ใช่ +1 จากเคสเทียบ]'; end if;
    -- แก้แถวที่ไม่มีอยู่ → แจ้งว่าไม่พบ · แอดมินลบได้
    begin perform public.admin_save_service_partner(-1, 'move', 'พาร์ทเนอร์ทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, true); bad := bad || ' [แก้ id ที่ไม่มีได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ไม่พบพาร์ทเนอร์นี้' then bad := bad || ' [แก้ id ที่ไม่มี: ' || e || ']'; end if; end;
    perform public.admin_delete_service_partner(sp2);
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if exists (select 1 from public.service_partners where id = sp2) then bad := bad || ' [แอดมินลบไม่ได้]'; end if;
    if not exists (select 1 from public.service_partners where id = sp1) then bad := bad || ' [ผู้ใช้ทั่วไปลบ sp1 ได้]'; end if;
    msg := msg || case when bad = '' then E'\n[70] admin_save/delete_service_partner: ผู้ใช้ทั่วไป/แอดมิน aal1/anon เรียกไม่ได้ · โซนว่าง/ไม่มีเบอร์และ LINE/ไม่เลือกบริการ/ไม่มี consent/เบอร์ ------/เบอร์ผิด ถูกปฏิเสธด้วยข้อความไทย · แก้ id ที่ไม่มีแจ้งไม่พบ ✓'
      else E'\n[70] FAIL' || bad end;
    -- [71] PDPA ความยินยอมของพาร์ทเนอร์: เปิดแสดงเบอร์/LINE (active) ได้เมื่อบันทึกความยินยอมแล้ว · ความยินยอมเดิมไม่ถูกทับ
    --   เคส no_consent ใน [70] ต่างจากเคสเทียบแค่ p_consent · เคสแรกของ [71] ต่างจาก no_consent แค่ active = false
    bad := '';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    begin
      spr := public.admin_save_service_partner(null, 'laundry', 'ซักทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, false, false);
      sp2 := spr.id;
      if spr.active or spr.consent_at is not null then bad := bad || ' [active=false ไม่มี consent บันทึกค่าผิด]'; end if;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [active=false ไม่มี consent ไม่ผ่าน: ' || e || ']'; end;
    -- เปิดแสดงโดยยังไม่มี consent (ต่างจากบรรทัดบนแค่ active)
    begin perform public.admin_save_service_partner(sp2, 'laundry', 'ซักทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, false);
      bad := bad || ' [เปิดแสดงโดยไม่มี consent ได้]';
    exception when others then get stacked diagnostics e = message_text;
      if e <> 'ต้องได้รับความยินยอมจากพาร์ทเนอร์ก่อนแสดงเบอร์/LINE บนเว็บ' then bad := bad || ' [เปิดแสดงไม่มี consent ล้มด้วย: ' || e || ']'; end if; end;
    -- บันทึกความยินยอม (ยังไม่เปิดแสดง)
    spr := public.admin_save_service_partner(sp2, 'laundry', 'ซักทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, false, true);
    if spr.consent_at is null or spr.consent_by is distinct from a or spr.active then bad := bad || ' [บันทึก consent ไม่ถูก]'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    -- จำลองว่าได้ความยินยอมไว้นานแล้ว เพื่อตรวจว่าไม่ถูกทับด้วย now()
    update public.service_partners set consent_at = '2026-01-01 10:00+07', active = false where id = sp1;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    -- มี consent แล้ว เปิดแสดงภายหลังโดยไม่ส่ง p_consent → ผ่าน
    begin spr := public.admin_save_service_partner(sp1, 'move', 'ย้ายไวทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true);
      if not spr.active then bad := bad || ' [เปิดแสดงภายหลังแต่ active ยังเป็น false]'; end if;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [มี consent แล้วเปิดแสดงไม่ได้: ' || e || ']'; end;
    -- ส่ง p_consent ซ้ำ → คงค่าเดิม
    spr := public.admin_save_service_partner(sp1, 'move', 'ย้ายไวทดสอบ', null, null, array['ขามเรียง'], '0812345678', null, 100, true, true);
    if spr.consent_at <> '2026-01-01 10:00+07'::timestamptz then bad := bad || ' [consent เดิมถูกทับ: ' || spr.consent_at || ']'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    -- log มีแค่ consent true/false ไม่มีเบอร์
    select detail::text into tx from public.admin_log where action = 'service_partner_save' and target = sp1::text order by id desc limit 1;
    if tx is null or (tx::jsonb ->> 'consent') is distinct from 'true' then bad := bad || ' [log ไม่มี consent=true: ' || coalesce(tx, '-') || ']'; end if;
    if tx like '%0812345678%' then bad := bad || ' [log มีเบอร์โทร]'; end if;
    -- ระดับตาราง (superuser ข้าม RPC): เคสเทียบผ่าน · active ไม่มี consent ชน constraint · เบอร์ '------' ชน check
    begin insert into public.service_partners (service, name, zones, phone, active) values ('move', 'ตรงตาราง', '{ขามเรียง}', '0812345678', false);
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [insert ตรงเคสเทียบไม่ผ่าน: ' || e || ']'; end;
    begin insert into public.service_partners (service, name, zones, phone, active, owner_id, review_status) values ('clean', 'ตรงตาราง', '{ขามเรียง}', '0812345678', true, o, 'approved');
      bad := bad || ' [ตาราง: active ไม่มี consent ได้]';
    exception when others then get stacked diagnostics e = constraint_name;
      if e <> 'service_partners_active_consent' then bad := bad || ' [active ไม่มี consent ชน: ' || coalesce(e, '-') || ']'; end if; end;
    begin insert into public.service_partners (service, name, zones, phone, active) values ('move', 'ตรงตาราง', '{ขามเรียง}', '------', false);
      bad := bad || ' [ตาราง: เบอร์ ------ ได้]';
    exception when others then get stacked diagnostics e = constraint_name;
      if e <> 'service_partners_phone_check' then bad := bad || ' [เบอร์ ------ ชน: ' || coalesce(e, '-') || ']'; end if; end;
    msg := msg || case when bad = '' then E'\n[71] PDPA พาร์ทเนอร์: ปิดแสดงไม่มี consent ผ่าน · เปิดแสดงไม่มี consent ถูกปฏิเสธ · มี consent แล้วเปิดภายหลังผ่าน · consent เดิมไม่ถูกทับ · log มีแค่ consent ไม่มีเบอร์ · ตารางบังคับ consent และเบอร์ต้องมีตัวเลข ✓'
      else E'\n[71] FAIL' || bad end;
  end;

  -- [72]–[77] (20261218000004): ค่าจองบ้านเช่ารวมเงินประกัน · จำนวนห้องนอน · บัญชีทดสอบข้ามการชำระ
  --   ทุกเคสที่ "ต้องโดนปฏิเสธ" ใช้คำขอ/ข้อมูลชุดเดียวกับเคสที่ผ่าน ต่างแค่ 1 เงื่อนไข และตรวจข้อความ/constraint ที่ทำให้ล้ม
  declare
    tt uuid := gen_random_uuid(); uu uuid := gen_random_uuid();
    hp2 bigint; hr bigint; rp2 bigint; rr bigint; sp bigint; sr bigint; tq public.requests; uq public.requests;
    rate numeric; d0 jsonb; d1 jsonb; tpay public.payments; pend bigint; res2 text; base int;
  begin
    bad := '';
    select booking_rate into rate from public.app_settings limit 1;
    insert into auth.users (id, email, aud, role) values
      (tt, 't-tester@example.test', 'authenticated', 'authenticated'), (uu, 't-user72@example.test', 'authenticated', 'authenticated');
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
      values (o, 'house', 'mu', 'ขามเรียง', 'บ้านเช่า 72', 'x', 18, 7) returning id into hp2;
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit, bedrooms) values (hp2, 'B1', 1, true, 4500, 3000, 3) returning id into hr;
    insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
      values (o, 'rent', 'mu', 'ขามเรียง', 'หอ 72', 'x', 18, 7) returning id into rp2;
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (rp2, '72', 1, true, 2800, 3200) returning id into rr;
    insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, contract_end, dorm_consent)
      values (o, 'resale', 'mu', 'ขามเรียง', 'หอขายต่อ 72', 'x', 18, 7, current_date + 100, true) returning id into sp;
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit, ask_price) values (sp, '73', 1, true, 2900, 2000, 9000) returning id into sr;
    execute 'reset role';

    -- [72] ฐานค่าจอง: บ้านเช่า = เงินประกัน · หอ = เงินประกัน (ไม่ใช่ค่าห้อง) · ขายต่อ = มูลค่าสัญญา (ไม่บวกประกัน)
    select public.booking_base_price(p, r) into base from public.posts p join public.rooms r on r.post_id = p.id where r.id = hr;
    if base is distinct from 3000 then bad := bad || format(' [ฐานบ้านเช่า %s ต้อง 3000]', base); end if;
    select public.booking_base_price(p, r) into base from public.posts p join public.rooms r on r.post_id = p.id where r.id = rr;
    if base is distinct from 3200 then bad := bad || format(' [ฐานหอ %s ต้อง 3200]', base); end if;
    select public.booking_base_price(p, r) into base from public.posts p join public.rooms r on r.post_id = p.id where r.id = sr;
    if base is distinct from 9000 then bad := bad || format(' [ฐานขายต่อ %s ต้อง 9000]', base); end if;
    execute format(as_user, tt); execute 'set local role authenticated';
    tq := public.create_request(hr, 'เทส', '0855555555', 'tester');
    execute 'reset role';
    execute format(as_user, uu); execute 'set local role authenticated';
    uq := public.create_request(rr, 'ยู', '0844444444', 'uu72');
    execute 'reset role';
    if tq.student_fee is distinct from greatest(round(3000 * rate), 1)::int then
      bad := bad || format(' [ค่าจองบ้านเช่า %s ต้อง %s]', tq.student_fee, greatest(round(3000 * rate), 1)); end if;
    if uq.student_fee is distinct from greatest(round(3200 * rate), 1)::int then
      bad := bad || format(' [ค่าจองหอ %s ต้อง %s]', uq.student_fee, greatest(round(3200 * rate), 1)); end if;
    -- ระหว่างมีผู้จอง: แก้เงินประกันไม่ได้ (ฐานค่าจองบ้านเช่า) · แก้จำนวนห้องนอนได้ (ต่างกันแค่คอลัมน์)
    execute format(as_user, o); execute 'set local role authenticated';
    begin update public.rooms set deposit = 3500 where id = hr; bad := bad || ' [แก้เงินประกันระหว่างมีผู้จองได้]';
    exception when others then get stacked diagnostics e = message_text;
      if e <> 'แก้ราคาไม่ได้ระหว่างมีผู้จองห้องนี้' then bad := bad || ' [แก้ประกันล้มด้วย: ' || e || ']'; end if; end;
    begin update public.rooms set bedrooms = 4 where id = hr;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [แก้ห้องนอนระหว่างมีผู้จองไม่ได้: ' || e || ']'; end;
    execute 'reset role';
    msg := msg || case when bad = '' then format(E'\n[72] ค่าจองบ้านเช่า %s บาท = %s%% ของเงินประกัน 3,000 · หอ %s บาท (เงินประกัน 3,200 ไม่ใช่ค่าห้อง 2,800) · ขายต่อคิดจากมูลค่าสัญญา 9,000 · แก้ประกันระหว่างมีผู้จองไม่ได้ แก้ห้องนอนได้ ✓',
        tq.student_fee, round(rate * 100, 2), uq.student_fee) else E'\n[72] FAIL' || bad end;

    -- [73] จำนวนห้องนอน 1–20 หรือว่าง
    bad := '';
    if (select bedrooms from public.rooms where id = hr) is distinct from 4::smallint then bad := bad || ' [bedrooms ไม่ถูกบันทึก]'; end if;
    execute format(as_user, o); execute 'set local role authenticated';
    foreach i in array array[0, 21, -1] loop
      begin insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit, bedrooms) values (hp2, 'B2', 1, true, 4500, 3000, i);
        bad := bad || format(' [bedrooms=%s ลงได้]', i);
      exception when others then get stacked diagnostics e = constraint_name;
        if e is distinct from 'rooms_bedrooms_check' then bad := bad || format(' [bedrooms=%s ล้มด้วย %s]', i, coalesce(e, '-')); end if; end;
    end loop;
    begin update public.rooms set bedrooms = 21 where id = hr; bad := bad || ' [แก้ bedrooms=21 ได้]';
    exception when others then get stacked diagnostics e = constraint_name;
      if e is distinct from 'rooms_bedrooms_check' then bad := bad || ' [แก้ 21 ล้มด้วย ' || coalesce(e, '-') || ']'; end if; end;
    -- เคสเทียบ: ค่าขอบ 1 และ 20 ผ่าน
    begin insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit, bedrooms) values (hp2, 'B3', 1, true, 4500, 3000, 20);
      insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit, bedrooms) values (hp2, 'B4', 1, true, 4500, 3000, 1);
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [bedrooms 1/20 ลงไม่ได้: ' || e || ']'; end;
    execute 'reset role';
    msg := msg || case when bad = '' then E'\n[73] จำนวนห้องนอน: เจ้าของใส่/แก้ได้ · 1 และ 20 ผ่าน · 0 / 21 / -1 ชน rooms_bedrooms_check ✓' else E'\n[73] FAIL' || bad end;

    -- [74] payment_testers: ผู้ใช้ทั่วไปอ่าน/เขียนตรงไม่ได้ · is_payment_tester ตอบถูก
    bad := '';
    execute format(as_user, uu); execute 'set local role authenticated';
    begin perform count(*) from public.payment_testers; bad := bad || ' [ผู้ใช้อ่าน payment_testers ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [select ล้มด้วย ' || e || ']'; end if; end;
    begin insert into public.payment_testers (user_id) values (uu); bad := bad || ' [ผู้ใช้เพิ่มตัวเองเป็น tester ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [insert ล้มด้วย ' || e || ']'; end if; end;
    if public.is_payment_tester() then bad := bad || ' [ผู้ใช้ทั่วไป is_payment_tester = true]'; end if;
    execute 'reset role';
    insert into public.payment_testers (user_id, note) values (tt, 'rules_test');
    execute format(as_user, tt); execute 'set local role authenticated';
    if not public.is_payment_tester() then bad := bad || ' [tester is_payment_tester = false]'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    begin perform public.is_payment_tester(); bad := bad || ' [anon เรียก is_payment_tester ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [anon is_payment_tester ล้มด้วย ' || e || ']'; end if; end;
    begin perform public.test_skip_payment(tq.id); bad := bad || ' [anon เรียก test_skip_payment ได้]';
    exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [anon test_skip ล้มด้วย ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    msg := msg || case when bad = '' then E'\n[74] payment_testers: ผู้ใช้ทั่วไป select/insert ได้ 42501 · is_payment_tester false/true ถูก · anon เรียก RPC ไม่ได้ ✓' else E'\n[74] FAIL' || bad end;

    -- [75] test_skip_payment: ทุกเคสปฏิเสธใช้คำขอเดียวกับเคสผ่าน ต่างแค่ 1 เงื่อนไข
    bad := '';
    -- ไม่ใช่ tester (คำขอของตัวเอง สถานะ stpay ห้องว่าง)
    execute format(as_user, uu); execute 'set local role authenticated';
    begin perform public.test_skip_payment(uq.id); bad := bad || ' [ผู้ใช้ทั่วไปข้ามการชำระได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'บัญชีนี้ใช้ปุ่มทดสอบไม่ได้' then bad := bad || ' [ไม่ใช่ tester ล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    -- tester แต่คำขอเป็นของคนอื่น
    execute format(as_user, tt); execute 'set local role authenticated';
    begin perform public.test_skip_payment(uq.id); bad := bad || ' [tester ข้ามคำขอของคนอื่นได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ไม่พบการจองนี้' then bad := bad || ' [คำขอคนอื่นล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    if (select status from public.requests where id = uq.id) <> 'stpay' then bad := bad || ' [คำขอของคนอื่นเปลี่ยนสถานะ]'; end if;
    -- ห้องไม่ว่าง → ปฏิเสธ ไม่สร้าง payment / ไม่เปิดเรื่องคืนเงิน
    update public.rooms set status = 'rented' where id = hr;
    execute format(as_user, tt); execute 'set local role authenticated';
    begin perform public.test_skip_payment(tq.id); bad := bad || ' [ห้องไม่ว่างก็ข้ามได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ห้องนี้ไม่ว่างแล้ว' then bad := bad || ' [ห้องไม่ว่างล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    update public.rooms set status = 'available' where id = hr;
    if exists (select 1 from public.payments where request_id = tq.id) then bad := bad || ' [ห้องไม่ว่างแต่สร้าง payment]'; end if;
    -- มีสลิปรอตรวจค้าง
    insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path) values (tt, 'booking_fee', tq.student_fee, tq.id, 'X', tt || '/pend72.jpg') returning id into pend;
    execute format(as_user, tt); execute 'set local role authenticated';
    begin perform public.test_skip_payment(tq.id); bad := bad || ' [มีสลิปค้างก็ข้ามได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ส่งสลิปแล้ว รอทีมงานตรวจ' then bad := bad || ' [สลิปค้างล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    update public.payments set status = 'rejected', reviewed_at = now() where id = pend;
    -- หมดเวลาชำระ (ยังไม่ถูก cron ปิด)
    update public.requests set student_deadline = now() - interval '1 minute' where id = tq.id;
    execute format(as_user, tt); execute 'set local role authenticated';
    begin perform public.test_skip_payment(tq.id); bad := bad || ' [หมดเวลาแล้วก็ข้ามได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'การจองนี้หมดเวลาชำระหรือไม่อยู่ในขั้นชำระแล้ว' then bad := bad || ' [หมดเวลาล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    update public.requests set student_deadline = now() + interval '30 minutes' where id = tq.id;
    -- ถูกระงับบัญชี
    update public.profiles set banned_at = now() where id = tt;
    execute format(as_user, tt); execute 'set local role authenticated';
    begin perform public.test_skip_payment(tq.id); bad := bad || ' [บัญชีถูกระงับก็ข้ามได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'บัญชีของคุณถูกระงับ%' then bad := bad || ' [ระงับล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);  -- guard_banned ดู auth.uid() ของ claims ที่ค้างอยู่
    update public.profiles set banned_at = null where id = tt;
    -- เจ้าของประกาศไม่ใช่บัญชีทดสอบ (ประกาศจริง) → ปฏิเสธ ไม่สร้าง payment
    execute format(as_user, tt); execute 'set local role authenticated';
    begin perform public.test_skip_payment(tq.id); bad := bad || ' [ข้ามการชำระบนประกาศของเจ้าของจริงได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ปุ่มทดสอบใช้ได้เฉพาะประกาศของบัญชีทดสอบ' then bad := bad || ' [ประกาศจริงล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if exists (select 1 from public.payments where request_id = tq.id and status = 'approved') then bad := bad || ' [ประกาศจริงแต่สร้าง payment]'; end if;
    -- เจ้าของประกาศเป็นแอดมิน (เจ้าของเว็บลงประกาศทดสอบเอง) → ข้ามได้ ทั้งที่เจ้าของไม่อยู่ใน payment_testers
    update public.profiles set role = 'admin' where id = o;
    -- เคสผ่าน (ภาพรวมแอดมินก่อน/หลัง)
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated'; d0 := public.admin_dashboard(30); execute 'reset role';
    execute format(as_user, tt); execute 'set local role authenticated';
    begin res2 := public.test_skip_payment(tq.id);
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [tester ข้ามไม่ได้: ' || e || ']'; end;
    execute 'reset role';
    select * into tq from public.requests where id = tq.id;
    select * into tpay from public.payments where request_id = tq.id and status = 'approved';
    if res2 is distinct from 'open' or tq.status <> 'open' or tq.discount_code is null then
      bad := bad || format(' [ผล %s คำขอ %s]', res2, tq.status); end if;
    if (select status from public.rooms where id = hr) <> 'reserved' then bad := bad || ' [ห้องไม่เป็น reserved]'; end if;
    if tpay.id is null or not tpay.is_test or tpay.amount <> tq.student_fee or tpay.ref <> 'TEST-SKIP' or tpay.verified_by is not null or tpay.slip_purged_at is null then
      bad := bad || format(' [payment ทดสอบผิด: %s]', to_jsonb(tpay)); end if;
    if not exists (select 1 from public.admin_log where action = 'test_skip_payment' and target = tq.id::text and actor_id = tt) then bad := bad || ' [ไม่มี log]'; end if;
    if exists (select 1 from public.disputes where payment_id = tpay.id) then bad := bad || ' [เปิดเรื่องคืนเงินให้ยอดทดสอบ]'; end if;
    update public.profiles set role = 'user' where id = o;
    -- ข้ามซ้ำคำขอเดิม (open แล้ว)
    execute format(as_user, tt); execute 'set local role authenticated';
    begin perform public.test_skip_payment(tq.id); bad := bad || ' [ข้ามซ้ำได้]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'การจองนี้หมดเวลาชำระหรือไม่อยู่ในขั้นชำระแล้ว' then bad := bad || ' [ข้ามซ้ำล้มด้วย: ' || e || ']'; end if; end;
    execute 'reset role';
    msg := msg || case when bad = '' then E'\n[75] test_skip_payment: ไม่ใช่ tester / คำขอคนอื่น / ห้องไม่ว่าง / สลิปค้าง / หมดเวลา / ถูกระงับ / ประกาศของเจ้าของจริง / ข้ามซ้ำ ถูกปฏิเสธ · tester ข้ามได้ คำขอ open ห้อง reserved payment is_test=true + log ไม่มีเรื่องคืนเงิน ✓'
      else E'\n[75] FAIL' || bad end;

    -- [76] ภาพรวมแอดมินไม่นับยอดทดสอบเป็นรายได้
    bad := '';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated'; d1 := public.admin_dashboard(30); execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if coalesce(tpay.amount, 0) < 1 then bad := bad || ' [ไม่มียอดทดสอบให้เทียบ]'; end if;
    if d1 -> 'revenue' is distinct from d0 -> 'revenue' then bad := bad || format(' [revenue เปลี่ยน %s → %s]', d0 -> 'revenue', d1 -> 'revenue'); end if;
    if (select sum((x ->> 'revenue')::int) from jsonb_array_elements(d1 -> 'daily') x) is distinct from (select sum((x ->> 'revenue')::int) from jsonb_array_elements(d0 -> 'daily') x) then
      bad := bad || ' [daily revenue นับยอดทดสอบ]'; end if;
    -- กันเทสต์ผ่านลอยๆ: ถ้ายอดนี้เป็นเงินจริง ต้องถูกนับ
    update public.payments set is_test = false where id = tpay.id;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated'; d1 := public.admin_dashboard(30); execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    update public.payments set is_test = true where id = tpay.id;
    if (d1 #>> '{revenue,all_time}')::int is distinct from (d0 #>> '{revenue,all_time}')::int + tpay.amount then bad := bad || ' [เคสเทียบ (เงินจริง) ไม่ถูกนับ]'; end if;
    msg := msg || case when bad = '' then format(E'\n[76] ภาพรวมแอดมิน: ยอดทดสอบ %s บาทไม่ถูกนับใน revenue/daily (ถ้าเป็นเงินจริงจะถูกนับ) ✓', tpay.amount) else E'\n[76] FAIL' || bad end;

    -- [77] ยอดทดสอบไม่เปิดเรื่องคืนเงิน: ผู้ใช้แจ้งเอง / เจ้าของยกเลิกการจอง (เทียบกับแถวเดียวกันแบบเงินจริง)
    bad := '';
    execute format(as_user, tt); execute 'set local role authenticated';
    begin perform public.open_dispute(tpay.id, 'refund', 'ทดสอบ', 'room_taken');
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [open_dispute ยอดทดสอบล้ม: ' || e || ']'; end;
    execute 'reset role';
    if exists (select 1 from public.disputes where payment_id = tpay.id) then bad := bad || ' [แจ้งคืนเงินยอดทดสอบได้]'; end if;
    delete from public.disputes where payment_id = tpay.id;  -- ให้เคสเทียบด้านล่างไม่ชนกฎ "มีเรื่องค้างอยู่แล้ว"
    update public.payments set is_test = false where id = tpay.id;
    execute format(as_user, tt); execute 'set local role authenticated';
    -- ขอเงินคืนต้องมีเหตุผล (20261220000004): ไม่เลือก / key แปลก / "อื่นๆ" ไม่พิมพ์ → ไม่ผ่าน
    begin perform public.open_dispute(tpay.id, 'refund', 'ทดสอบ'); bad := bad || ' [ขอเงินคืนไม่มีเหตุผลผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'เลือกเหตุผลที่ขอเงินคืนก่อน' then bad := bad || ' [ไม่มีเหตุผล: ' || e || ']'; end if; end;
    begin perform public.open_dispute(tpay.id, 'refund', 'ทดสอบ', 'bogus'); bad := bad || ' [เหตุผลแปลกผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'เหตุผลที่ขอเงินคืนไม่ถูกต้อง' then bad := bad || ' [เหตุผลแปลก: ' || e || ']'; end if; end;
    begin perform public.open_dispute(tpay.id, 'refund', '   ', 'other'); bad := bad || ' [อื่นๆ ไม่พิมพ์ผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'เลือก "อื่นๆ" ต้องพิมพ์เหตุผลที่ขอเงินคืน' then bad := bad || ' [อื่นๆ ว่าง: ' || e || ']'; end if; end;
    -- เหตุผลจากรายการ ไม่ต้องเล่ารายละเอียด
    begin perform public.open_dispute(tpay.id, 'refund', '', 'room_taken');
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [เคสเทียบ open_dispute ล้ม: ' || e || ']'; end;
    execute 'reset role';
    if not exists (select 1 from public.disputes where payment_id = tpay.id) then bad := bad || ' [เคสเทียบ (เงินจริง) เปิดเรื่องไม่ได้]'; end if;
    if not exists (select 1 from public.disputes where payment_id = tpay.id and refund_reason = 'room_taken' and detail = '-') then
      bad := bad || ' [ไม่ได้เก็บเหตุผล room_taken]'; end if;
    delete from public.disputes where payment_id = tpay.id;
    update public.payments set is_test = true where id = tpay.id;
    update public.rooms set reserved_at = now() - interval '73 hours' where id = hr;
    execute format(as_user, o); execute 'set local role authenticated';
    perform public.set_room_status(hr, 'available');
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if (select status from public.requests where id = tq.id) <> 'expired' then bad := bad || ' [เจ้าของยกเลิกแล้วคำขอไม่ปิด]'; end if;
    if exists (select 1 from public.disputes where payment_id = tpay.id) then bad := bad || ' [ยกเลิกแล้วเปิดเรื่องคืนเงินยอดทดสอบ]'; end if;
    msg := msg || case when bad = '' then E'\n[77] ยอดทดสอบ: แจ้งคืนเงินเอง/เจ้าของยกเลิกการจอง ไม่สร้างเรื่องคืนเงิน (แถวเดียวกันแบบเงินจริงสร้างได้) ✓' else E'\n[77] FAIL' || bad end;

    -- [78] ผู้ใช้ตั้ง is_test เองไม่ได้: insert / update ตรงเข้าตารางไม่มีสิทธิ์ ทั้งแถวของตัวเองและคนอื่น
    bad := '';
    begin
      execute format(as_user, uu); execute 'set local role authenticated';
      begin insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path, status, is_test)
        values (uu, 'booking_fee', uq.student_fee, uq.id, 'X', uu || '/fake78.jpg', 'approved', true);
        bad := bad || ' [ผู้ใช้ insert payment is_test/approved เองได้]';
      exception when others then get stacked diagnostics e = returned_sqlstate; if e <> '42501' then bad := bad || ' [insert ล้มด้วย ' || e || ']'; end if; end;
      begin update public.payments set is_test = false where id = tpay.id; bad := bad || ' [ผู้ใช้อื่นแก้ is_test ได้]';
      exception when insufficient_privilege then null; end;
      execute 'reset role';
      execute format(as_user, tt); execute 'set local role authenticated';
      begin update public.payments set is_test = false, refunded_amount = 0 where id = tpay.id; bad := bad || ' [เจ้าของแถวแก้ is_test ของตัวเองได้]';
      exception when insufficient_privilege then null; end;
      execute 'reset role';
      perform set_config('request.jwt.claims', '', true);
      if not (select is_test from public.payments where id = tpay.id) then bad := bad || ' [is_test ถูกเปลี่ยน]'; end if;
      if exists (select 1 from public.payments where slip_path = uu || '/fake78.jpg') then bad := bad || ' [มีแถวปลอมในตาราง]'; end if;
    end;
    msg := msg || case when bad = '' then E'\n[78] payments.is_test: ผู้ใช้ insert ตรง (approved + is_test) และ update is_test ของตัวเอง/คนอื่น ได้ 42501 ✓' else E'\n[78] FAIL' || bad end;
  end;

  -- [79]–[84] (20261218000005): เลิกใช้ระบบแจ้งเตือน LINE · ยังกรอก LINE ID ได้
  -- [79] คอลัมน์/ตาราง LINE ที่เลิกใช้ถูกลบแล้ว
  bad := '';
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles'
             and column_name in ('line_user_id', 'line_linked_at', 'line_friend')) then bad := bad || ' [ยังมีคอลัมน์ line_user_id/line_linked_at/line_friend]'; end if;
  if to_regclass('public.line_messages') is not null then bad := bad || ' [ยังมีตาราง line_messages]'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'line_id') then
    bad := bad || ' [คอลัมน์ line_id หายไปด้วย]'; end if;
  if exists (select 1 from vault.secrets where name = 'line_notify_key') then bad := bad || ' [ยังมี vault secret line_notify_key]'; end if;
  msg := msg || case when bad = '' then E'\n[79] ไม่มีคอลัมน์ line_user_id/line_linked_at/line_friend · ไม่มีตาราง line_messages / secret line_notify_key · line_id ยังอยู่ ✓' else E'\n[79] FAIL' || bad end;

  -- [80] ไม่มี trigger requests_notify_line และฟังก์ชัน LINE เดิม
  bad := '';
  if exists (select 1 from pg_trigger where tgname = 'requests_notify_line') then bad := bad || ' [ยังมี trigger requests_notify_line]'; end if;
  if exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
             where ns.nspname = 'public' and p.proname in ('notify_owner_line', 'line_key_ok', 'unlink_line')) then
    bad := bad || ' [ยังมีฟังก์ชัน notify_owner_line/line_key_ok/unlink_line]'; end if;
  msg := msg || case when bad = '' then E'\n[80] ไม่มี trigger requests_notify_line · ไม่มีฟังก์ชัน notify_owner_line/line_key_ok/unlink_line ✓' else E'\n[80] FAIL' || bad end;

  -- [81] ไม่มีฟังก์ชันใน public ที่ยังอ้างคอลัมน์/ตาราง LINE ที่ลบไป (plpgsql ไม่ตรวจตอน drop column)
  select string_agg(p.proname, ', ') into tx from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'public' and p.prosrc ~ '(line_user_id|line_linked_at|line_friend|line_messages|line_notify_key)';
  msg := msg || case when tx is null then E'\n[81] ไม่มีฟังก์ชันที่ยังอ้าง line_user_id/line_friend/line_messages/line_notify_key ✓' else E'\n[81] FAIL ยังอ้างอยู่: ' || tx end;

  -- [82] ผู้ใช้ยังแก้ LINE ID ของตัวเองได้ (guard ใหม่ไม่พัง) และถูกบันทึกประวัติ
  bad := '';
  declare nrow int;
  begin
    execute format(as_user, s2); execute 'set local role authenticated';
    begin update public.profiles set line_id = 'newline82' where id = s2; get diagnostics nrow = row_count;
      if nrow <> 1 then bad := bad || format(' [แก้ได้ %s แถว]', nrow); end if;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [แก้ line_id ล้ม: ' || e || ']'; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if (select line_id from public.profiles where id = s2) is distinct from 'newline82' then bad := bad || ' [ค่าไม่เปลี่ยน]'; end if;
    if not exists (select 1 from public.profile_changes where user_id = s2 and field = 'line_id' and new_value = 'newline82') then bad := bad || ' [ไม่บันทึกประวัติ]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[82] ผู้ใช้แก้ LINE ID ของตัวเองได้ + บันทึกใน profile_changes ✓' else E'\n[82] FAIL' || bad end;

  -- [83] guard ยังกันผู้ใช้แก้ role / verify_status ของตัวเอง (ต่างจาก [82] แค่คอลัมน์ที่แก้)
  bad := '';
  execute format(as_user, s2); execute 'set local role authenticated';
  begin update public.profiles set role = 'admin' where id = s2; bad := bad || ' [แก้ role เป็น admin ได้]';
  exception when others then get stacked diagnostics e = message_text; if e <> 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้' then bad := bad || ' [role ล้มด้วย: ' || e || ']'; end if; end;
  begin update public.profiles set verify_status = 'approved' where id = s2; bad := bad || ' [แก้ verify_status ได้]';
  exception when others then get stacked diagnostics e = message_text; if e <> 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้' then bad := bad || ' [verify_status ล้มด้วย: ' || e || ']'; end if; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if (select role from public.profiles where id = s2) = 'admin' then bad := bad || ' [role เปลี่ยน]'; end if;
  msg := msg || case when bad = '' then E'\n[83] guard ยังกันผู้ใช้แก้ role / verify_status ของตัวเอง ✓' else E'\n[83] FAIL' || bad end;

  -- [84] เส้นทางจอง → ชำระ ยังทำงานหลังลบ LINE (ห้องใหม่ ผู้จองใหม่) และไม่ยิง net.http_post
  bad := '';
  declare r84 bigint; q84 public.requests; res84 jsonb; c84 int; u84 uuid := gen_random_uuid();
  begin
    insert into auth.users (id, email, aud, role) values (u84, 't-s84@example.test', 'authenticated', 'authenticated');
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'L84', 1, true, 3000, 3000) returning id into r84;
    execute 'reset role';
    execute format(as_user, u84); execute 'set local role authenticated';
    q84 := public.create_request(r84, 'ทดสอบ84', '0866666684', 'line84');
    execute 'reset role';
    if (select line_id from public.profiles where id = u84) is distinct from 'line84' then bad := bad || ' [LINE ID ของผู้จองไม่ถูกเก็บใน profiles]'; end if;
    select count(*) into c84 from net.calls;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
    res84 := public.booking_record_slip(u84, q84.id, u84 || '/slip84.jpg', true, 'TX-84', q84.student_fee, '{}');
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if res84 ->> 'status' is distinct from 'open' then bad := bad || ' [ผลตรวจสลิป ' || coalesce(res84 ->> 'status', 'null') || ']'; end if;
    if (select status from public.requests where id = q84.id) <> 'open' then bad := bad || ' [คำขอไม่เป็น open]'; end if;
    if (select status from public.rooms where id = r84) <> 'reserved' then bad := bad || ' [ห้องไม่เป็น reserved]'; end if;
    if (select count(*) from net.calls) <> c84 then bad := bad || ' [ยังยิง net.http_post]'; end if;
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']'; execute 'reset role';
  end;
  msg := msg || case when bad = '' then E'\n[84] จอง → ชำระค่าจอง → ติดจอง ทำงานปกติ · เก็บ LINE ID ผู้จอง · ไม่ยิง net.http_post ✓' else E'\n[84] FAIL' || bad end;

  -- =====================================================================
  -- [85]–[101] ตรวจความปลอดภัย 2026-12-19 (20261219000001–4)
  -- =====================================================================
  -- [85] TRUNCATE ข้าม RLS: anon / authenticated สั่งไม่ได้ทุกตาราง · anon insert ไม่ได้ทุกตาราง (ต้องเป็น 42501)
  bad := '';
  declare tb record; st text;
  begin
    for tb in select cl.relname from pg_class cl where cl.relnamespace = 'public'::regnamespace and cl.relkind = 'r' order by 1 loop
      perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
      -- ถ้าสั่งผ่าน ให้ย้อนทันที (P0099) ข้อมูลทดสอบข้ออื่นจะได้ไม่หาย
      begin execute format('truncate table public.%I cascade', tb.relname); raise exception using errcode = 'P0099';
      exception when others then get stacked diagnostics st = returned_sqlstate; end;
      if st <> '42501' then bad := bad || format(' [anon truncate %s: %s]', tb.relname, st); end if;
      begin execute format('insert into public.%I default values', tb.relname); raise exception using errcode = 'P0099';
      exception when others then get stacked diagnostics st = returned_sqlstate; end;
      if st <> '42501' then bad := bad || format(' [anon insert %s: %s]', tb.relname, st); end if;
      execute 'reset role';
      execute format(as_user, s1); execute 'set local role authenticated';
      begin execute format('truncate table public.%I cascade', tb.relname); raise exception using errcode = 'P0099';
      exception when others then get stacked diagnostics st = returned_sqlstate; end;
      if st <> '42501' then bad := bad || format(' [authenticated truncate %s: %s]', tb.relname, st); end if;
      execute 'reset role';
      -- สิทธิ์ระดับตาราง (RLS ก็ตอบ 42501 จึงต้องเช็กสิทธิ์ตรงด้วย ไม่งั้นแยกไม่ออก)
      if has_table_privilege('anon', format('public.%I', tb.relname), 'INSERT')
         or has_table_privilege('anon', format('public.%I', tb.relname), 'UPDATE')
         or has_table_privilege('anon', format('public.%I', tb.relname), 'DELETE') then
        bad := bad || format(' [anon ยังมีสิทธิ์เขียน %s]', tb.relname); end if;
      if has_table_privilege('authenticated', format('public.%I', tb.relname), 'REFERENCES')
         or has_table_privilege('authenticated', format('public.%I', tb.relname), 'TRIGGER')
         or has_table_privilege('anon', format('public.%I', tb.relname), 'TRIGGER') then
        bad := bad || format(' [%s ยังมี REFERENCES/TRIGGER]', tb.relname); end if;
    end loop;
    perform set_config('request.jwt.claims', '', true);
    if (select count(*) from public.posts) = 0 then bad := bad || ' [ตาราง posts ว่าง: truncate หลุด]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[85] anon/authenticated truncate ทุกตารางได้ 42501 · anon insert ทุกตารางได้ 42501 · ไม่มี REFERENCES/TRIGGER ✓' else E'\n[85] FAIL' || bad end;

  -- [86] ตารางใหม่ในอนาคต (default privileges): anon และ authenticated อ่านได้อย่างเดียว (RLS คุมต่อ) · ตารางที่ให้ผู้ใช้เขียนต้อง grant เอง
  bad := '';
  create table public.zz_default_priv_test (x int);
  if has_table_privilege('anon', 'public.zz_default_priv_test', 'INSERT') then bad := bad || ' [anon insert]'; end if;
  if has_table_privilege('anon', 'public.zz_default_priv_test', 'UPDATE') then bad := bad || ' [anon update]'; end if;
  if has_table_privilege('anon', 'public.zz_default_priv_test', 'DELETE') then bad := bad || ' [anon delete]'; end if;
  if has_table_privilege('anon', 'public.zz_default_priv_test', 'TRUNCATE') then bad := bad || ' [anon truncate]'; end if;
  if has_table_privilege('authenticated', 'public.zz_default_priv_test', 'INSERT, UPDATE, DELETE, TRUNCATE') then bad := bad || ' [authenticated เขียนได้]'; end if;
  if not has_table_privilege('authenticated', 'public.zz_default_priv_test', 'SELECT') then bad := bad || ' [authenticated อ่านไม่ได้]'; end if;
  drop table public.zz_default_priv_test;
  msg := msg || case when bad = '' then E'\n[86] ตารางใหม่: anon/authenticated อ่านได้อย่างเดียว เขียนไม่ได้จนกว่าจะ grant เอง ✓' else E'\n[86] FAIL' || bad end;

  -- [87] ฟีเจอร์เดิมของผู้ใช้ที่ล็อกอินยังเขียนได้ (favorites / support / profiles / posts / rooms / photos) · anon ยังอ่านหน้าเว็บได้
  bad := '';
  declare p87 bigint; r87 bigint; nrow int;
  begin
    execute format(as_user, o); execute 'set local role authenticated';
    begin
      insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
        values (o, 'rent', 'mu', 'ขามเรียง', 'หอทดสอบ87', 'x', 18, 7) returning id into p87;
      insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (p87, 'A87', 1, true, 2500, 2500) returning id into r87;
      update public.rooms set month_price = 2600 where id = r87; get diagnostics nrow = row_count;
      if nrow <> 1 then bad := bad || ' [แก้ราคาห้องไม่ได้]'; end if;
      insert into public.post_photos (post_id, path, sort) values (p87, o || '/p87.jpg', 0);
      delete from public.post_photos where post_id = p87; get diagnostics nrow = row_count;
      if nrow <> 1 then bad := bad || ' [ลบรูปไม่ได้]'; end if;
      update public.posts set description = 'แก้คำอธิบาย 87' where id = p87; get diagnostics nrow = row_count;
      if nrow <> 1 then bad := bad || ' [แก้ประกาศไม่ได้]'; end if;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [เจ้าของ: ' || e || ']'; end;
    execute 'reset role';
    execute format(as_user, s2); execute 'set local role authenticated';
    begin
      insert into public.favorites (user_id, post_id) values (s2, p87);
      delete from public.favorites where user_id = s2 and post_id = p87;
      insert into public.support_messages (user_id, body) values (s2, 'สอบถามครับ 87');
      perform id, subject_id, post_label, stars, body, owner_reply from public.reviews limit 1;
      begin perform author_id from public.reviews limit 1; bad := bad || ' [ผู้ใช้เห็น reviews.author_id]';
      exception when insufficient_privilege then null; end;
      begin perform request_id from public.reviews limit 1; bad := bad || ' [ผู้ใช้เห็น reviews.request_id]';
      exception when insufficient_privilege then null; end;
      update public.profiles set nickname = 'ทดสอบ87' where id = s2;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ผู้ใช้: ' || e || ']'; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    begin
      perform count(*) from public.posts; perform count(*) from public.rooms; perform count(*) from public.amenities;
      perform id, stars, body, owner_reply from public.reviews limit 1;
      begin perform author_id from public.reviews limit 1; bad := bad || ' [anon เห็น reviews.author_id]';
      exception when insufficient_privilege then null; end;
      begin perform request_id from public.reviews limit 1; bad := bad || ' [anon เห็น reviews.request_id]';
      exception when insufficient_privilege then null; end;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [anon อ่าน: ' || e || ']'; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if (select nickname from public.profiles where id = s2) is distinct from 'ทดสอบ87' then bad := bad || ' [ชื่อไม่เปลี่ยน]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[87] ผู้ใช้ที่ล็อกอินลงประกาศ/ห้อง/รูป ถูกใจ ส่งข้อความ แก้โปรไฟล์ได้ตามเดิม · anon/ผู้ใช้อ่านประกาศ/รีวิวได้ แต่ไม่เห็น author_id/request_id ✓' else E'\n[87] FAIL' || bad end;

  -- [88] submit_verification: แบบ 7 อาร์กิวเมนต์ถูกลบ · แบบ 8 รับค่าปกติ · ค่าผิดได้ข้อความไทย
  bad := '';
  declare u88 uuid := gen_random_uuid(); v88 bigint; code88 text;
  begin
    if exists (select 1 from pg_proc where proname = 'submit_verification' and pronamespace = 'public'::regnamespace and pronargs = 7) then
      bad := bad || ' [ยังมีแบบ 7 อาร์กิวเมนต์]'; end if;
    insert into auth.users (id, email, aud, role) values (u88, 't-v88@example.test', 'authenticated', 'authenticated');
    execute format(as_user, u88); execute 'set local role authenticated';
    code88 := public.get_verify_code();
    foreach tx in array array[
      'kind=null', 'name=' || repeat('ก', 121), 'phone=12345', 'phone=0812345678' || repeat('-', 11), 'line=' || repeat('a', 51),
      'selfie=' || s1 || '/x.jpg', 'selfie=' || u88 || '/x.svg', 'card=' || u88 || '/../x.jpg', 'doc=' || u88 || '/x.html'] loop
      begin
        perform public.submit_verification(
          case when tx = 'kind=null' then null else 'rent' end,
          case when tx like 'name=%' then substr(tx, 6) else 'สมชาย ทดสอบ' end,
          case when tx like 'phone=%' then substr(tx, 7) else '081-234-5678' end,
          case when tx like 'line=%' then substr(tx, 6) else 'line88' end, code88,
          case when tx like 'selfie=%' then substr(tx, 8) else u88 || '/selfie-1.jpg' end,
          case when tx like 'card=%' then substr(tx, 6) else u88 || '/card-1.jpg' end,
          case when tx like 'doc=%' then substr(tx, 5) end);
        bad := bad || ' [ผ่าน: ' || left(tx, 30) || ']';
      exception when others then get stacked diagnostics e = message_text, h = returned_sqlstate;
        if h <> 'P0001' or e !~ '[ก-๛]' then bad := bad || format(' [%s → %s %s]', left(tx, 30), h, e); end if;
      end;
    end loop;
    -- รูปต้องอัปโหลดจริง และเป็นคนละรูป (20261223000003)
    foreach tx in array array['/selfie-1.jpg|รูปยังไม่ได้อัปโหลด%', '/card-1.jpg|รูปหน้าบัตรกับ%'] loop
      begin perform public.submit_verification('rent', 'สมชาย ทดสอบ', '081-234-5678', 'line88', code88, u88 || split_part(tx, '|', 1), u88 || '/card-1.jpg', null);
        bad := bad || ' [ไฟล์ไม่ครบแต่ผ่าน]';
      exception when others then get stacked diagnostics e = message_text; if e not like split_part(tx, '|', 2) then bad := bad || ' [ไฟล์ไม่ครบ: ' || e || ']'; end if; end;
    end loop;
    execute 'reset role';
    insert into storage.objects (bucket_id, name, owner) values ('id-verification', u88 || '/selfie-1.jpg', u88), ('id-verification', u88 || '/card-1.jpg', u88);
    execute 'set local role authenticated';
    begin
      v88 := public.submit_verification('rent', 'สมชาย ทดสอบ', '081-234-5678', 'line88', code88, u88 || '/selfie-1.jpg', u88 || '/card-1.jpg', null);
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ค่าปกติล้ม: ' || e || ']'; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if v88 is null or (select verify_status from public.profiles where id = u88) <> 'pending' then bad := bad || ' [ค่าปกติไม่ถูกบันทึก]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[88] submit_verification: ไม่มีแบบ 7 อาร์กิวเมนต์ · ค่าว่าง/ยาวเกิน/เบอร์ผิด/ไฟล์คนอื่น/svg/html/.. ถูกปฏิเสธด้วยข้อความไทย 9 แบบ · ค่าปกติ (เบอร์มีขีด) ผ่าน ✓' else E'\n[88] FAIL' || bad end;

  -- [89] IDOR: คนนอกขอข้อมูลติดต่อคำขอที่ชำระแล้ว ได้ข้อความเดียวกับ id ที่ไม่มี · รายงานประกาศที่ซ่อน = ไม่พบ
  bad := '';
  declare u89 uuid := gen_random_uuid(); paid bigint; e1 text; e2 text; hp bigint;
  begin
    insert into auth.users (id, email, aud, role) values (u89, 't-u89@example.test', 'authenticated', 'authenticated');
    select rq.id into paid from public.requests rq where rq.discount_code is not null and rq.status = 'open' limit 1;
    if paid is null then bad := bad || ' [ไม่มีคำขอที่ชำระแล้วให้ทดสอบ]'; end if;
    insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, admin_hidden, admin_reason)
      values (o, 'rent', 'mu', 'ขามเรียง', 'หอซ่อน89', 'x', 18, 7, true, 'ทดสอบ') returning id into hp;
    execute format(as_user, u89); execute 'set local role authenticated';
    begin perform * from public.get_request_contact(paid); bad := bad || ' [คนนอกเห็นข้อมูลติดต่อ]';
    exception when others then get stacked diagnostics e1 = message_text; end;
    begin perform * from public.get_request_contact(-1); exception when others then get stacked diagnostics e2 = message_text; end;
    if e1 is distinct from e2 then bad := bad || format(' [ข้อความต่างกัน: "%s" / "%s"]', e1, e2); end if;
    begin perform public.report_post(hp, 'spam', null); bad := bad || ' [รายงานประกาศที่ซ่อนได้]';
    exception when others then get stacked diagnostics e1 = message_text; end;
    begin perform public.report_post(-1, 'spam', null); exception when others then get stacked diagnostics e2 = message_text; end;
    if e1 is distinct from e2 then bad := bad || format(' [report ข้อความต่างกัน: "%s" / "%s"]', e1, e2); end if;
    execute 'reset role';
    -- คู่สัญญายังดูได้ (กันเทสต์ผ่านเพราะฟังก์ชันพังทั้งหมด)
    execute format(as_user, (select student_id from public.requests where id = paid)); execute 'set local role authenticated';
    begin perform * from public.get_request_contact(paid);
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ผู้จองดูไม่ได้: ' || e || ']'; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
  end;
  msg := msg || case when bad = '' then E'\n[89] IDOR: คนนอกขอข้อมูลติดต่อ/รายงานประกาศที่ซ่อน ได้ข้อความเดียวกับ id ที่ไม่มี · ผู้จองยังดูได้ ✓' else E'\n[89] FAIL' || bad end;

  -- [90] ค่าว่าง (null) ไม่หลุดเป็นคำสั่งลบ/ปิด และได้ข้อความไทย
  bad := '';
  declare v90 bigint; d90 text; pr90 bigint; nopen int;
  begin
    execute format(as_user, o); execute 'set local role authenticated';
    begin perform public.set_room_status(r2, null); bad := bad || ' [set_room_status null ผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'สถานะห้องไม่ถูกต้อง' then bad := bad || ' [set_room_status: ' || e || ']'; end if; end;
    begin perform public.open_dispute(-1, null, 'x'); exception when others then null; end;
    execute 'reset role';
    -- admin_clear_verification_file(null) ต้องไม่ลบไฟล์สัญญา
    insert into public.verifications (user_id, kind, full_name, phone, line_id, code, selfie_path, card_path, doc_path, status)
      values (s2, 'resale', 'ทดสอบ', '0800000000', 'l', 'HS-1', s2 || '/s.jpg', s2 || '/c.jpg', s2 || '/d.pdf', 'approved') returning id into v90;
    insert into public.post_reports (post_id, reporter_id, reason) values (rpid, a, 'spam') returning id into pr90;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    begin perform public.admin_clear_verification_file(v90, null); bad := bad || ' [clear_file null ผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ระบุไฟล์ไม่ถูกต้อง' then bad := bad || ' [clear_file: ' || e || ']'; end if; end;
    begin perform public.admin_resolve_reports(rpid, null, null); bad := bad || ' [resolve_reports null ผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'คำสั่งไม่ถูกต้อง' then bad := bad || ' [resolve: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    select doc_path into d90 from public.verifications where id = v90;
    if d90 is null then bad := bad || ' [ไฟล์สัญญาถูกลบ]'; end if;
    if (select status from public.post_reports where id = pr90) <> 'open' then bad := bad || ' [รายงานถูกปิด]'; end if;
    -- open_dispute null kind: ใช้รายการชำระจริงของผู้จอง
    execute format(as_user, (select payer_id from public.payments where status = 'approved' and not is_test limit 1)); execute 'set local role authenticated';
    begin perform public.open_dispute((select id from public.payments where status = 'approved' and not is_test limit 1), null, 'รายละเอียด');
      bad := bad || ' [open_dispute null ผ่าน]';
    exception when others then get stacked diagnostics e = message_text;
      if e not in ('เลือกหัวข้อก่อน', 'รายการนี้มีเรื่องที่ทีมงานกำลังดูอยู่แล้ว', 'แจ้งได้ภายใน 60 วันหลังชำระ เกินแล้วติดต่อทีมงานทางข้อความ') then bad := bad || ' [open_dispute: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
  end;
  msg := msg || case when bad = '' then E'\n[90] ค่า null: set_room_status / open_dispute / admin_clear_verification_file / admin_resolve_reports ถูกปฏิเสธด้วยข้อความไทย · ไฟล์สัญญาไม่ถูกลบ · รายงานไม่ถูกปิด ✓' else E'\n[90] FAIL' || bad end;

  -- [91] ค่าที่ผู้ใช้ปลอมได้: created_at ของข้อความ/ประกาศ · reserved_at ของห้อง
  bad := '';
  declare u91 uuid := gen_random_uuid(); m91 timestamptz; p91 bigint; c91 timestamptz; nrow int;
  begin
    insert into auth.users (id, email, aud, role) values (u91, 't-u91@example.test', 'authenticated', 'authenticated');
    execute format(as_user, u91); execute 'set local role authenticated';
    -- 30 ข้อความลงวันที่ย้อนหลัง แล้วข้อความที่ 31 ต้องโดนเพดาน
    begin
      for i in 1..30 loop insert into public.support_messages (user_id, body, created_at) values (u91, 'ข้อความ ' || i, '2000-01-01'); end loop;
      begin insert into public.support_messages (user_id, body, created_at) values (u91, 'ข้อความ 31', '2000-01-01'); bad := bad || ' [ข้ามเพดาน 30/วันด้วยวันที่ปลอม]';
      exception when others then get stacked diagnostics e = message_text; if e <> 'ส่งข้อความได้สูงสุด 30 ข้อความต่อวัน' then bad := bad || ' [31: ' || e || ']'; end if; end;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [support: ' || e || ']'; end;
    execute 'reset role';
    select min(created_at) into m91 from public.support_messages where user_id = u91;
    if m91 < now() - interval '1 minute' then bad := bad || ' [created_at ข้อความเป็นค่าปลอม]'; end if;
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate, created_at)
      values (o, 'rent', 'mu', 'ขามเรียง', 'หอปักหมุด91', 'x', 18, 7, '2099-01-01') returning id, created_at into p91, c91;
    if c91 > now() + interval '1 minute' then bad := bad || ' [ลงวันที่อนาคตได้]'; end if;
    update public.posts set created_at = '2099-01-01' where id = p91;
    if (select created_at from public.posts where id = p91) > now() + interval '1 minute' then bad := bad || ' [แก้วันที่ลงประกาศได้]'; end if;
    begin update public.rooms set reserved_at = now() - interval '30 days' where id = r2; get diagnostics nrow = row_count;
      bad := bad || format(' [เจ้าของแก้ reserved_at ตรงได้ %s แถว]', nrow);
    exception when others then get stacked diagnostics e = message_text; if e <> 'เปลี่ยนสถานะห้องผ่านปุ่มในหน้าจัดการประกาศเท่านั้น' then bad := bad || ' [reserved_at: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
  end;
  msg := msg || case when bad = '' then E'\n[91] วันที่ปลอม: ข้อความช่วยเหลือ (ข้อ 31 ยังโดนเพดาน) / ประกาศ (ลง+แก้) ใช้เวลาเซิร์ฟเวอร์ · เจ้าของแก้ reserved_at ตรงไม่ได้ ✓' else E'\n[91] FAIL' || bad end;

  -- [92] จำกัดจำนวน: ประกาศ 20/วัน · รูป 20/ประกาศ · ห้อง 300/ประกาศ (ข้อที่ N ผ่าน ข้อที่ N+1 ไม่ผ่าน)
  bad := '';
  declare u92 uuid := gen_random_uuid(); p92 bigint;
  begin
    insert into auth.users (id, email, aud, role) values (u92, 't-u92@example.test', 'authenticated', 'authenticated');
    update public.profiles set verify_status = 'approved', verified_name = 'ทดสอบ เก้าสอง' where id = u92;
    execute format(as_user, u92); execute 'set local role authenticated';
    begin
      for i in 1..20 loop
        insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
          values (u92, 'rent', 'mu', 'ขามเรียง', 'หอ92-' || i, 'x', 18, 7) returning id into p92;
      end loop;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ประกาศที่ 1–20 ล้ม: ' || e || ']'; end;
    begin insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
        values (u92, 'rent', 'mu', 'ขามเรียง', 'หอ92-21', 'x', 18, 7); bad := bad || ' [ประกาศที่ 21 ผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ลงประกาศได้สูงสุด 20 ประกาศต่อวัน ลองใหม่พรุ่งนี้' then bad := bad || ' [21: ' || e || ']'; end if; end;
    begin
      for i in 1..20 loop insert into public.post_photos (post_id, path, sort) values (p92, u92 || '/p' || i || '.jpg', i); end loop;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [รูปที่ 1–20 ล้ม: ' || e || ']'; end;
    begin insert into public.post_photos (post_id, path, sort) values (p92, u92 || '/p21.jpg', 21); bad := bad || ' [รูปที่ 21 ผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ประกาศหนึ่งมีรูปได้สูงสุด 20 รูป' then bad := bad || ' [รูป 21: ' || e || ']'; end if; end;
    begin
      insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit)
        select p92, 'R' || g, 1, true, 2500, 0 from generate_series(1, 300) g;
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ห้องที่ 1–300 ล้ม: ' || e || ']'; end;
    begin insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (p92, 'R301', 1, true, 2500, 0); bad := bad || ' [ห้องที่ 301 ผ่าน]';
    exception when others then get stacked diagnostics e = message_text; if e <> 'ประกาศหนึ่งมีได้สูงสุด 300 ห้อง' then bad := bad || ' [ห้อง 301: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
  end;
  msg := msg || case when bad = '' then E'\n[92] จำกัดจำนวน: ประกาศ 20/วัน · รูป 20/ประกาศ · ห้อง 300/ประกาศ (ตัวที่ N ผ่าน ตัวที่ N+1 โดนด้วยข้อความไทย) ✓' else E'\n[92] FAIL' || bad end;

  -- [93] security_events / log_security / rate_hit
  bad := '';
  declare ok93 boolean[] := '{}'; n93 int;
  begin
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
    for i in 1..5 loop ok93 := ok93 || public.rate_hit('test93:' || s1, 3, interval '1 hour'); end loop;
    if not public.rate_hit('test93:' || s2, 3, interval '1 hour') then bad := bad || ' [key อื่นโดนนับรวม]'; end if;
    begin perform public.rate_hit('test93', 0, interval '1 hour'); bad := bad || ' [max 0 ผ่าน]'; exception when others then null; end;
    begin perform public.rate_hit('test93', 3, interval '-1 hour'); bad := bad || ' [window ติดลบผ่าน]'; exception when others then null; end;
    perform public.log_security('test_event', '{"x":1}');
    execute 'reset role';
    if ok93 is distinct from array[true, true, true, false, false] then bad := bad || format(' [ผลนับ %s]', ok93); end if;
    select count(*) into n93 from public.security_events where kind = 'rate_limited' and detail ->> 'key' = 'test93:' || s1;
    if n93 <> 1 then bad := bad || format(' [บันทึก rate_limited %s ครั้ง ต้องเป็น 1]', n93); end if;
    execute format(as_user, s1); execute 'set local role authenticated';
    if (select count(*) from public.security_events) <> 0 then bad := bad || ' [ผู้ใช้ทั่วไปอ่าน security_events ได้]'; end if;
    begin perform public.rate_hit('x', 1, interval '1 hour'); bad := bad || ' [ผู้ใช้เรียก rate_hit ได้]';
    exception when insufficient_privilege then null; end;
    begin perform public.log_security('test_event', '{}'); bad := bad || ' [ผู้ใช้เรียก log_security ได้]';
    exception when insufficient_privilege then null; end;
    begin insert into public.security_events (kind) values ('fake_event'); bad := bad || ' [ผู้ใช้ insert ได้]';
    exception when insufficient_privilege then null; end;
    begin delete from public.security_events; bad := bad || ' [ผู้ใช้ลบได้]';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    begin perform count(*) from public.security_events; bad := bad || ' [anon อ่านได้]'; exception when insufficient_privilege then null; end;
    begin perform count(*) from public.rate_limits; bad := bad || ' [anon อ่านตัวนับได้]'; exception when insufficient_privilege then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    if (select count(*) from public.security_events where kind = 'test_event') <> 1 then bad := bad || ' [แอดมินอ่านไม่เห็น]'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
  end;
  msg := msg || case when bad = '' then E'\n[93] rate_hit: max 3 → ผ่าน 3 ครั้ง ครั้งที่ 4–5 false · key แยกกัน · ค่าผิดถูกปฏิเสธ · บันทึก rate_limited 1 ครั้ง · ผู้ใช้/anon อ่าน/เขียน/เรียกไม่ได้ แอดมินอ่านได้ ✓' else E'\n[93] FAIL' || bad end;

  -- [94] admin_* ทุกตัวบันทึก admin_denied ก่อน raise · ข้อความเดิมไม่เปลี่ยน · แอดมินจริงยังใช้ได้
  bad := '';
  select string_agg(proname, ', ') into tx from pg_proc
   where pronamespace = 'public'::regnamespace and proname like 'admin\_%' and proname <> 'admin_file_logged'
     and prosrc not like '%log_security(''admin_denied''%';
  if tx is not null then bad := bad || ' [ไม่มี log: ' || tx || ']'; end if;
  execute format(as_user, s1); execute 'set local role authenticated';
  begin perform public.admin_set_role(s2, 'admin'); bad := bad || ' [ผู้ใช้ทั่วไปตั้งแอดมินได้]';
  exception when others then get stacked diagnostics e = message_text; if e <> 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)' then bad := bad || ' [ข้อความเปลี่ยน: ' || e || ']'; end if; end;
  execute 'reset role';
  execute format(as_user, a); execute 'set local role authenticated';   -- แอดมิน aal1
  begin perform public.admin_dashboard(30); bad := bad || ' [แอดมิน aal1 ผ่าน]';
  exception when others then get stacked diagnostics e = message_text; if e <> 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)' then bad := bad || ' [aal1: ' || e || ']'; end if; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  begin perform public.admin_dashboard(30); perform public.admin_list_users('', 5);
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [แอดมินจริงล้ม: ' || e || ']'; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if (select role from public.profiles where id = s2) = 'admin' then bad := bad || ' [s2 เป็นแอดมิน]'; end if;
  msg := msg || case when bad = '' then E'\n[94] admin_* ทุกตัวมี log_security(admin_denied) · ผู้ใช้ทั่วไป/แอดมิน aal1 ได้ข้อความเดิม · แอดมิน aal2 ใช้ได้ (ดู server log คำว่า security_event) ✓' else E'\n[94] FAIL' || bad end;

  -- [95] แอดมินแก้ข้อมูลตรงผ่าน API ถูกบันทึก (ไม่มีค่าในบันทึก) · RPC เดิมไม่บันทึกซ้ำ · เจ้าของแก้เองไม่บันทึก
  bad := '';
  declare n0 int; n1 int; l95 public.admin_log;
  begin
    select count(*) into n0 from public.admin_log where action like 'direct\_%';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    insert into public.blocked_terms (term, kind) values ('ทดสอบเก้าห้า', 'spam');
    update public.posts set description = 'แอดมินแก้ 95 ความลับ' where id = pid;
    perform public.admin_hide_post(rpid, 'ทดสอบ 95');
    perform public.admin_unhide_post(rpid);
    execute 'reset role';
    execute format(as_user, o); execute 'set local role authenticated';
    update public.posts set description = 'เจ้าของแก้ 95' where id = pid;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    select count(*) into n1 from public.admin_log where action like 'direct\_%';
    if n1 - n0 <> 2 then bad := bad || format(' [บันทึก direct_* %s แถว ต้องเป็น 2]', n1 - n0); end if;
    if not exists (select 1 from public.admin_log where action = 'direct_blocked_terms_insert' and detail ->> 'term' = 'ทดสอบเก้าห้า' and actor_id = a) then bad := bad || ' [ไม่บันทึกคำต้องห้าม]'; end if;
    select * into l95 from public.admin_log where action = 'direct_posts_update' order by id desc limit 1;
    if l95.id is null or l95.detail -> 'cols' <> '["description"]'::jsonb or l95.actor_id <> a then bad := bad || format(' [บันทึกแก้ประกาศผิด %s]', l95.detail); end if;
    if l95.detail::text like '%ความลับ%' then bad := bad || ' [บันทึกมีเนื้อหา]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[95] แอดมินเพิ่มคำต้องห้าม/แก้ประกาศคนอื่นตรงถูกบันทึก (เก็บแค่ชื่อคอลัมน์) · ซ่อน/เปิดผ่าน RPC และเจ้าของแก้เองไม่บันทึกซ้ำ ✓' else E'\n[95] FAIL' || bad end;

  -- [96] notifications.link ห้ามอักขระควบคุม/backslash (กัน "/<tab>/evil.com" → "//evil.com") · ลิงก์ปกติผ่าน
  bad := '';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  foreach tx in array array[E'/\t/evil.com', E'/\n/evil.com', E'/\r//evil.com', '/a\b', E'/p/1\u0001x', '//evil.com', '/\evil.com'] loop
    begin perform public.admin_send_notification('news', 'หัวข้อ', null, tx, 'all'); bad := bad || format(' [ผ่าน %L]', tx);
    exception when others then get stacked diagnostics e = message_text; if e <> 'ลิงก์ต้องเป็นหน้าในเว็บ เช่น /?kind=rent' then bad := bad || format(' [%L: %s]', tx, e); end if; end;
  end loop;
  begin
    perform public.admin_send_notification('news', 'หัวข้อ', null, '/p/12#rv3', 'all');
    perform public.admin_send_notification('news', 'หัวข้อ', null, '/?kind=rent&zone=ขามเรียง', 'all');
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ลิงก์ปกติล้ม: ' || e || ']'; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  -- ระดับตาราง (ทางที่ไม่ผ่าน RPC เช่น notify() ภายใน)
  begin insert into public.notifications (audience, kind, title, link) values ('all', 'news', 'x', E'/\t/evil.com'); bad := bad || ' [ตารางรับ tab]';
  exception when check_violation then null; end;
  if not exists (select 1 from pg_constraint where conname = 'notifications_link_safe' and convalidated) then bad := bad || ' [constraint ยังไม่ validate]'; end if;
  msg := msg || case when bad = '' then E'\n[96] notifications.link: tab/newline/CR/backslash/อักขระควบคุม/"//" ถูกปฏิเสธ 7 แบบ (RPC + ตาราง) · ลิงก์ปกติ/มีภาษาไทยผ่าน ✓' else E'\n[96] FAIL' || bad end;

  -- [97] test_skip_payment ไม่ใส่สถานะภายในลงข้อความที่ผู้ใช้เห็น
  select prosrc into tx from pg_proc where proname = 'test_skip_payment' and pronamespace = 'public'::regnamespace;
  msg := msg || case when tx like '%ไม่สำเร็จ (%)%' or tx ~ 'raise exception [^;]*(sqlerrm|, *res)' then E'\n[97] FAIL ข้อความ error ยังแนบสถานะภายใน'
    else E'\n[97] test_skip_payment: ข้อความ error ทั่วไป ไม่แนบสถานะภายใน/SQLERRM (บันทึกใน server log) ✓' end;

  -- [98] storage: bucket สาธารณะไม่รับ svg/html · ทุก bucket มีเพดานขนาด · policy บังคับโฟลเดอร์ตัวเอง + ชื่อไฟล์/นามสกุลปลอดภัย
  bad := '';
  if exists (select 1 from storage.buckets where public and (allowed_mime_types is null
             or exists (select 1 from unnest(allowed_mime_types) m where m !~ '^image/(jpeg|png|webp)$'))) then
    bad := bad || ' [bucket สาธารณะรับชนิดอื่นนอกจาก jpeg/png/webp]'; end if;
  if exists (select 1 from storage.buckets where file_size_limit is null or file_size_limit > 2097152) then bad := bad || ' [bucket ไม่จำกัดขนาด]'; end if;
  execute format(as_user, o); execute 'set local role authenticated';
  foreach tx in array array['slips|' || o || '/a.svg', 'slips|' || o || '/a.html', 'room-photos|' || o || '/a.svg',
                            'slips|' || s1 || '/a.jpg', 'slips|' || o || '/../' || s1 || '/a.jpg', 'slips|' || o || '/a.jpg.html',
                            'site-assets|' || o || '/a.jpg', 'id-verification|' || o || '/a.svg'] loop
    begin insert into storage.objects (bucket_id, name, owner) values (split_part(tx, '|', 1), split_part(tx, '|', 2), o);
      bad := bad || ' [อัปโหลดได้: ' || tx || ']';
    exception when insufficient_privilege then null; end;
  end loop;
  begin
    insert into storage.objects (bucket_id, name, owner) values ('slips', o || '/booking-1-1734567890123.jpg', o);
    insert into storage.objects (bucket_id, name, owner) values ('room-photos', o || '/12-1734567890123-0.jpg', o);
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ชื่อไฟล์ปกติล้ม: ' || e || ']'; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  msg := msg || case when bad = '' then E'\n[98] storage: bucket สาธารณะรับแค่ jpeg/png/webp ทุก bucket ≤ 2 MB · svg/html/โฟลเดอร์คนอื่น/../site-assets ของผู้ใช้ ถูกปฏิเสธ 8 แบบ · ชื่อไฟล์แบบหน้าเว็บผ่าน ✓' else E'\n[98] FAIL' || bad end;

  -- [99] เงิน (จากชุดทดสอบของฟ้า): ผู้ใช้แก้ค่าจอง/แทรกการชำระ/เปลี่ยนสถานะ/เรียกฟังก์ชันระบบเองไม่ได้ · สลิปเดียวใช้สองคำขอไม่ได้
  bad := '';
  declare u99 uuid := gen_random_uuid(); w99 uuid := gen_random_uuid(); ra bigint; rb bigint; qa public.requests; qb public.requests; st text;
  begin
    insert into auth.users (id, email, aud, role) values (u99, 't-u99@example.test', 'authenticated', 'authenticated'), (w99, 't-w99@example.test', 'authenticated', 'authenticated');
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'M99a', 1, true, 3000, 3000) returning id into ra;
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'M99b', 1, true, 3000, 3000) returning id into rb;
    execute 'reset role';
    execute format(as_user, u99); execute 'set local role authenticated';
    qa := public.create_request(ra, 'เก้าเก้า', '0866666699', 'line99');
    begin update public.requests set student_fee = 1 where id = qa.id; bad := bad || ' [A1 แก้ student_fee ได้]';
    exception when insufficient_privilege then null; end;
    begin insert into public.payments (payer_id, kind, amount, request_id, ref, slip_path, status)
      values (u99, 'booking_fee', 1, qa.id, 'x', u99 || '/x99.jpg', 'approved'); bad := bad || ' [A2 แทรกการชำระ approved ได้]';
    exception when others then get stacked diagnostics st = returned_sqlstate; if st <> '42501' then bad := bad || ' [A2 ' || st || ']'; end if; end;
    begin update public.requests set status = 'open' where id = qa.id; bad := bad || ' [A3 เปลี่ยนสถานะเองได้]';
    exception when insufficient_privilege then null; end;
    begin perform public.booking_record_slip(u99, qa.id, u99 || '/a.jpg', true, 'TX', qa.student_fee, null); bad := bad || ' [A4 เรียก booking_record_slip ได้]';
    exception when insufficient_privilege then null; end;
    begin perform public.cancel_paid_booking(ra, 'x'); bad := bad || ' [A5 เรียก cancel_paid_booking ได้]';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    select * into qa from public.requests where id = qa.id;
    if qa.student_fee < 90 or qa.status <> 'stpay' then bad := bad || format(' [คำขอถูกแก้ fee=%s status=%s]', qa.student_fee, qa.status); end if;
    execute format(as_user, w99); execute 'set local role authenticated';
    qb := public.create_request(rb, 'อีกคน', '0866666698', 'line98');
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
    perform public.booking_record_slip(u99, qa.id, u99 || '/slip99.jpg', true, 'TX-DUP99', qa.student_fee, '{}');
    begin perform public.booking_record_slip(w99, qb.id, w99 || '/slip99.jpg', true, 'TX-DUP99', qb.student_fee, '{}');
      if (select status from public.requests where id = qb.id) = 'open' then bad := bad || ' [B1 สลิปเดียวใช้สองคำขอได้]'; end if;
    exception when others then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if (select status from public.requests where id = qa.id) <> 'open' then bad := bad || ' [คำขอแรกที่ชำระถูกต้องไม่เป็น open]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[99] เงิน: A1 แก้ค่าจอง 0 แถว · A2 แทรกการชำระ 42501 · A3 เปลี่ยนสถานะ 0 แถว · A4/A5 เรียกฟังก์ชันระบบไม่ได้ · B1 สลิปซ้ำ (transRef เดิม) ใช้คำขอที่สองไม่ได้ · คำขอแรกจองสำเร็จ ✓' else E'\n[99] FAIL' || bad end;

  -- [100] PDPA: pdpa_mark_purged ล้างข้อความผลตรวจสลิปที่เก่ากว่า 90 วัน (ใหม่กว่าไม่แตะ) และล้าง slip_check พร้อมรูปสลิป
  bad := '';
  declare c_old bigint; c_new bigint; p100 bigint;
  begin
    insert into public.slip_checks (user_id, request_id, result, code, message, created_at) values (s1, null, 'rejected', 1, 'ผู้โอน นาย ก ทดสอบ', now() - interval '91 days') returning id into c_old;
    insert into public.slip_checks (user_id, request_id, result, code, message, created_at) values (s1, null, 'rejected', 1, 'ผู้โอน นาย ข ทดสอบ', now() - interval '89 days') returning id into c_new;
    select id into p100 from public.payments where slip_check is not null limit 1;
    if p100 is null then update public.payments set slip_check = '{"sender":"x"}' where id = (select id from public.payments limit 1) returning id into p100; end if;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
    perform public.pdpa_mark_purged(jsonb_build_array(jsonb_build_object('ref_kind', 'slip', 'ref_id', p100)));
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if (select message from public.slip_checks where id = c_old) is not null then bad := bad || ' [ข้อความเก่าไม่ถูกล้าง]'; end if;
    if (select message from public.slip_checks where id = c_new) is null then bad := bad || ' [ข้อความใหม่ถูกล้างด้วย]'; end if;
    if (select slip_check from public.payments where id = p100) is not null then bad := bad || ' [slip_check ไม่ถูกล้าง]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[100] PDPA: ข้อความผลตรวจสลิปเกิน 90 วันถูกล้าง (89 วันยังอยู่) · slip_check ถูกล้างพร้อมรูปสลิป ✓' else E'\n[100] FAIL' || bad end;

  -- [101] create_request: เบอร์ไม่มีตัวเลข ('abc') / เลขไทย ถูกปฏิเสธและเบอร์เดิมไม่หาย · เบอร์ปกติแบบมีขีดผ่าน (พบโดยต้น QA)
  bad := '';
  declare u101 uuid := gen_random_uuid(); r101 bigint; q101 public.requests;
  begin
    insert into auth.users (id, email, aud, role) values (u101, 't-u101@example.test', 'authenticated', 'authenticated');
    update public.profiles set phone = '0811112222' where id = u101;
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'P101', 1, true, 3000, 3000) returning id into r101;
    execute 'reset role';
    execute format(as_user, u101); execute 'set local role authenticated';
    foreach tx in array array['abc', '๐๘๑๒๓๔๕๖๗๘', '---', '12345'] loop
      begin perform public.create_request(r101, 'หนึ่งศูนย์หนึ่ง', tx, 'line101'); bad := bad || format(' [ผ่าน %L]', tx);
      exception when others then get stacked diagnostics e = message_text, h = returned_sqlstate;
        if h <> 'P0001' or e <> 'เบอร์โทรต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0' then bad := bad || format(' [%L → %s %s]', tx, h, e); end if;
      end;
    end loop;
    execute 'reset role';
    if (select phone from public.profiles where id = u101) is distinct from '0811112222' then
      bad := bad || format(' [เบอร์เดิมเปลี่ยนเป็น %s]', coalesce((select phone from public.profiles where id = u101), 'NULL')); end if;
    if exists (select 1 from public.requests where student_id = u101) then bad := bad || ' [มีคำขอถูกสร้าง]'; end if;
    execute format(as_user, u101); execute 'set local role authenticated';
    begin q101 := public.create_request(r101, 'หนึ่งศูนย์หนึ่ง', '081-999-8888', 'line101');
    exception when others then get stacked diagnostics e = message_text; bad := bad || ' [เบอร์ปกติล้ม: ' || e || ']'; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if q101.id is null or q101.status <> 'stpay' then bad := bad || ' [คำขอปกติไม่ถูกสร้าง]'; end if;
    if (select phone from public.profiles where id = u101) is distinct from '0819998888' then bad := bad || ' [เบอร์ใหม่ไม่ถูกบันทึก]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[101] create_request: เบอร์ abc / เลขไทย / --- / 5 หลัก ถูกปฏิเสธด้วยข้อความไทย เบอร์เดิมไม่หาย ไม่มีคำขอ · 081-999-8888 ผ่านและบันทึกเป็น 0819998888 ✓' else E'\n[101] FAIL' || bad end;

  -- [102] การจองที่ชำระแล้วถูกยกเลิก (เจ้าของกด "ว่าง" → คืนเงิน) → ทั้งสองฝ่ายดูเบอร์/LINE ไม่ได้ทันที · แอดมินยังดูได้
  bad := '';
  declare r85 bigint; q85 public.requests; c85 record; u85 uuid := gen_random_uuid();
  begin
    insert into auth.users (id, email, aud, role) values (u85, 't-s85@example.test', 'authenticated', 'authenticated');
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'L85', 1, true, 3000, 3000) returning id into r85;
    execute 'reset role';
    execute format(as_user, u85); execute 'set local role authenticated';
    q85 := public.create_request(r85, 'ทดสอบ85', '0866666685', 'line85');
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
    perform public.booking_record_slip(u85, q85.id, u85 || '/slip85.jpg', true, 'TX-85', q85.student_fee, '{}');
    execute 'reset role';
    -- ระหว่างติดจอง: ผู้จองเห็นเบอร์เจ้าของ
    execute format(as_user, u85); execute 'set local role authenticated';
    select * into c85 from public.get_request_contact(q85.id);
    if c85.phone is distinct from '0811111111' then bad := bad || ' [ติดจองแล้วแต่ผู้จองไม่เห็นเบอร์]'; end if;
    execute 'reset role';
    -- เจ้าของยกเลิก (ตั้งห้องเป็นว่าง) → ระบบคืนเงิน
    update public.rooms set reserved_at = now() - interval '73 hours' where id = r85;
    execute format(as_user, o); execute 'set local role authenticated';
    perform public.set_room_status(r85, 'available');
    execute 'reset role';
    if (select status from public.requests where id = q85.id) <> 'expired' then bad := bad || ' [การจองไม่ถูกยกเลิก]'; end if;
    execute format(as_user, u85); execute 'set local role authenticated';
    begin perform public.get_request_contact(q85.id); bad := bad || ' [ผู้จองยังเห็นเบอร์หลังยกเลิก]';
    exception when others then null; end;
    execute 'reset role';
    execute format(as_user, o); execute 'set local role authenticated';
    begin perform public.get_request_contact(q85.id); bad := bad || ' [เจ้าของยังเห็นเบอร์หลังยกเลิก]';
    exception when others then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    select * into c85 from public.get_request_contact(q85.id);
    if c85.phone is distinct from '0866666685' then bad := bad || ' [แอดมินดูเบอร์ผู้จองที่ยกเลิกแล้วไม่ได้]'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']'; execute 'reset role';
  end;
  msg := msg || case when bad = '' then E'\n[102] จองที่ชำระแล้วถูกยกเลิก → ผู้จองและเจ้าของดูเบอร์/LINE ไม่ได้ทันที · แอดมินยังดูได้ ✓' else E'\n[102] FAIL' || bad end;

  -- [103] นับบัญชีที่ใช้งาน: ผู้ใช้ส่งสัญญาณของตัวเองได้ แต่อ่านตาราง/ดูตัวเลขรวมไม่ได้ · แอดมิน (2 ชั้น) เห็นตัวเลข
  bad := '';
  begin
    execute format(as_user, s1); execute 'set local role authenticated';
    perform public.touch_activity();
    perform public.touch_activity(); -- ซ้ำภายใน 1 นาที ไม่พัง
    begin perform count(*) from public.user_activity; bad := bad || ' [ผู้ใช้อ่านตาราง user_activity ได้]';
    exception when others then null; end;
    begin perform public.admin_active_users(); bad := bad || ' [ผู้ใช้ทั่วไปดูตัวเลขรวมได้]';
    exception when others then null; end;
    execute 'reset role';
    if (select count(*) from public.user_activity where user_id = s1) <> 1 then bad := bad || ' [ไม่ได้บันทึกเวลาใช้งาน]'; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    res := public.admin_active_users();
    if (res->>'now')::int < 1 or (res->>'month')::int < (res->>'now')::int then bad := bad || ' [ตัวเลขรวมผิด ' || res::text || ']'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    -- คนที่ไม่ได้เข้าสู่ระบบ เรียกไม่ได้
    execute 'set local role anon';
    begin perform public.touch_activity(); bad := bad || ' [anon เรียก touch_activity ได้]';
    exception when others then null; end;
    execute 'reset role';
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']'; execute 'reset role';
  end;
  msg := msg || case when bad = '' then E'\n[103] นับบัญชีที่ใช้งาน: ผู้ใช้ส่งสัญญาณได้ อ่านตารางและตัวเลขรวมไม่ได้ · แอดมินเห็นตัวเลข ✓' else E'\n[103] FAIL' || bad end;

  -- [104] รีวิวติดตัวผู้ลงประกาศ: รีวิวเดียวต่อคน · ประกาศถูกลบรีวิวยังอยู่ · คะแนนรวมและโปรไฟล์สาธารณะ · โปรไฟล์ผู้หาห้องไม่เปิด
  bad := '';
  begin
    if (select subject_id from public.reviews where author_id = s1 and post_id = pid) is distinct from o then bad := bad || ' [รีวิวไม่ได้ผูกกับเจ้าของประกาศ]'; end if;
    execute format(as_user, s1); execute 'set local role authenticated';
    if not public.can_review_user(o) then bad := bad || ' [ลูกค้าเช็กสิทธิ์รีวิวไม่ผ่าน]'; end if;
    perform public.submit_user_review(o, 3, 'รีวิวผ่านหน้าโปรไฟล์') ;
    execute 'reset role';
  exception when others then get stacked diagnostics e = message_text;
    -- แก้ซ้ำภายใน 1 นาทีถูกปฏิเสธได้ (กันสแปม) ถือว่าปกติ
    if e not like 'เพิ่งแก้ไปเมื่อกี้%' then bad := bad || ' [ล้ม: ' || e || ']'; end if; execute 'reset role';
  end;
  begin
    if (select count(*) from public.reviews where author_id = s1 and subject_id = o) <> 1 then bad := bad || ' [รีวิวคนเดิมซ้ำได้]'; end if;
    execute format(as_user, vid_dummy); execute 'set local role authenticated'; -- บัญชีที่ไม่เคยจอง (s2 จ่ายค่าจองไปแล้วใน [18])
    if public.can_review_user(o) then bad := bad || ' [คนที่ไม่เคยจ่ายค่าจองรีวิวได้]'; end if;
    begin perform public.submit_user_review(o, 5, 'ดี'); bad := bad || ' [คนที่ไม่เคยจองส่งรีวิวได้]'; exception when others then null; end;
    execute 'reset role';
    execute format(as_user, o); execute 'set local role authenticated';
    begin perform public.submit_user_review(o, 5, 'ดีมาก'); bad := bad || ' [รีวิวตัวเองได้]'; exception when others then null; end;
    execute 'reset role';
    execute 'set local role anon';
    if (select count from public.user_ratings where user_id = o) < 1 then bad := bad || ' [คะแนนรวมไม่ขึ้น]'; end if;
    if (public.public_profile(o) ->> 'id') is distinct from o::text then bad := bad || ' [โปรไฟล์ผู้ลงประกาศไม่เปิด]'; end if;
    if public.public_profile(s2) is not null then bad := bad || ' [โปรไฟล์ผู้หาห้องเปิดต่อสาธารณะ]'; end if;
    if public.public_profile(o) ? 'phone' or public.public_profile(o) ? 'line_id' then bad := bad || ' [โปรไฟล์หลุดเบอร์/LINE]'; end if;
    execute 'reset role';
    -- ลบประกาศขายต่อ (ไม่มีรีวิว) ไม่กระทบ · ลบประกาศหลัก → รีวิวยังอยู่ post_id เป็น null
    delete from public.posts where id = pid;
    set constraints all immediate;
    if not exists (select 1 from public.reviews where author_id = s1 and subject_id = o and post_id is null and post_label is not null) then
      bad := bad || ' [ลบประกาศแล้วรีวิวหาย]'; end if;
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']'; execute 'reset role';
  end;
  msg := msg || case when bad = '' then E'\n[104] รีวิวติดตัวผู้ลงประกาศ: 1 รีวิวต่อคน · ลบประกาศรีวิวยังอยู่ · คะแนนรวม/โปรไฟล์ถูกต้อง · โปรไฟล์ผู้หาห้องไม่เปิด ✓' else E'\n[104] FAIL' || bad end;

  -- [105] รีวิวไม่ระบุตัวคนเขียน (20261222000003): my_review เห็นเฉพาะของตัวเอง · คำตอบของ reply_review ไม่มี author_id / request_id
  bad := '';
  declare r105 public.reviews; id105 bigint;
  begin
    select id into id105 from public.reviews where author_id = s1 and subject_id = o;
    update public.reviews set owner_reply_at = now() - interval '5 minutes', hidden = false where id = id105;
    execute format(as_user, s1); execute 'set local role authenticated';
    if (public.my_review(o) ->> 'id')::bigint is distinct from id105 then bad := bad || ' [คนเขียนไม่เห็นรีวิวตัวเอง]'; end if;
    if public.my_review(o) ?| array['author_id', 'request_id'] then bad := bad || ' [my_review ส่งคอลัมน์ลับ]'; end if;
    execute 'reset role';
    execute format(as_user, vid_dummy); execute 'set local role authenticated';
    if public.my_review(o) is not null then bad := bad || ' [คนอื่นได้รีวิวที่ตัวเองไม่ได้เขียน]'; end if;
    execute 'reset role';
    execute format(as_user, o); execute 'set local role authenticated';
    if public.my_review(o) is not null then bad := bad || ' [ผู้ลงประกาศได้รีวิวของลูกค้าผ่าน my_review]'; end if;
    r105 := public.reply_review(id105, 'ขอบคุณครับ 105');
    if r105.id is distinct from id105 or r105.owner_reply is distinct from 'ขอบคุณครับ 105' then bad := bad || ' [ตอบรีวิวไม่สำเร็จ]'; end if;
    if r105.author_id is not null or r105.request_id is not null then bad := bad || ' [reply_review บอกว่าใครรีวิว]'; end if;
    begin perform r.id from public.reviews r where r.author_id = s1; bad := bad || ' [กรองด้วย author_id ได้]';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    if (select author_id from public.reviews where id = id105) is distinct from s1 then bad := bad || ' [ค่าในตารางหาย]'; end if;
    execute 'set local role anon';
    begin perform public.my_review(o); bad := bad || ' [anon เรียก my_review ได้]'; exception when insufficient_privilege then null; end;
    execute 'reset role';
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']'; execute 'reset role';
  end;
  msg := msg || case when bad = '' then E'\n[105] รีวิวไม่ระบุตัวคนเขียน: my_review เห็นเฉพาะของตัวเอง · reply_review ไม่ส่ง author_id/request_id · กรองด้วย author_id ไม่ได้ ✓' else E'\n[105] FAIL' || bad end;

  -- [106] สลิปซ้ำตอนแอดมินตรวจเอง (20261222000004): ไฟล์เดียวกัน / เลขอ้างอิงเดียวกัน อนุมัติซ้ำไม่ได้ · ผู้ส่งปลอม slip_hash ไม่ได้
  bad := '';
  declare p1 bigint; p2 bigint; p3 bigint; p4 bigint;
  begin
    insert into storage.objects (bucket_id, name, owner_id, metadata) values
      ('slips', s1 || '/d106a.jpg', s1, '{"eTag":"\"aaa106\""}'), ('slips', s2 || '/d106b.jpg', s2, '{"eTag":"\"aaa106\""}'),
      ('slips', s2 || '/d106c.jpg', s2, '{"eTag":"\"ccc106\""}');
    insert into public.payments (payer_id, kind, amount, ref, slip_path) values (s1, 'owner_cycle', 10, 'D1', s1 || '/d106a.jpg') returning id into p1;
    insert into public.payments (payer_id, kind, amount, ref, slip_path) values (s2, 'owner_cycle', 10, 'D2', s2 || '/d106b.jpg') returning id into p2;
    insert into public.payments (payer_id, kind, amount, ref, slip_path) values (s2, 'owner_cycle', 10, 'D3', s2 || '/d106c.jpg') returning id into p3;
    insert into public.payments (payer_id, kind, amount, ref, slip_path, slip_hash) values (s2, 'owner_cycle', 10, 'D4', s2 || '/none106.jpg', 'fake') returning id into p4;
    if (select slip_hash from public.payments where id = p1) is distinct from 'aaa106' then bad := bad || ' [ไม่เก็บลายนิ้วมือไฟล์]'; end if;
    if (select slip_hash from public.payments where id = p4) is not null then bad := bad || ' [ผู้ส่งกำหนด slip_hash เองได้]'; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    begin perform public.admin_review_payment(p1, true, null, '12'); bad := bad || ' [รับเลขอ้างอิงสั้นเกิน]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'เลขอ้างอิงในสลิปไม่ถูกต้อง%' then bad := bad || ' [เลขสั้น: ' || e || ']'; end if; end;
    perform public.admin_review_payment(p1, true, null, ' 2026-abC 106x ');
    begin perform public.admin_review_payment(p2, true); bad := bad || ' [ไฟล์เดิมอนุมัติซ้ำได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'สลิปนี้เป็นไฟล์เดียวกับใบ%' then bad := bad || ' [ไฟล์ซ้ำ: ' || e || ']'; end if; end;
    begin perform public.admin_review_payment(p3, true, null, '2026ABC106X'); bad := bad || ' [เลขเดิมอนุมัติซ้ำได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'เลขอ้างอิงนี้ใช้กับสลิป%' then bad := bad || ' [เลขซ้ำ: ' || e || ']'; end if; end;
    perform public.admin_review_payment(p2, false, 'สลิปซ้ำ', 'ignored999');
    perform public.admin_review_payment(p3, true);
    execute 'reset role';
    if (select slip_trans_ref from public.payments where id = p1) is distinct from '2026abC106x' then bad := bad || ' [ไม่เก็บเลขอ้างอิง]'; end if;
    if not exists (select 1 from public.payments where id = p2 and status = 'rejected' and slip_trans_ref is null) then bad := bad || ' [ปฏิเสธสลิปซ้ำไม่ได้]'; end if;
    if (select status from public.payments where id = p3) <> 'approved' then bad := bad || ' [อนุมัติแบบไม่กรอกเลขไม่ได้]'; end if;
    begin update public.payments set slip_trans_ref = '2026ABC106X' where id = p3; bad := bad || ' [index ไม่กันตัวพิมพ์ต่าง]';
    exception when unique_violation then null; end;
    execute format(as_user, s1); execute 'set local role authenticated';
    begin perform public.admin_review_payment(p4, true, null, 'HACK106'); bad := bad || ' [ผู้ใช้ทั่วไปอนุมัติสลิปได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'เฉพาะแอดมิน%' then bad := bad || ' [' || e || ']'; end if; end;
    execute 'reset role';
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']'; execute 'reset role';
  end;
  msg := msg || case when bad = '' then E'\n[106] สลิปซ้ำ (แอดมินตรวจเอง): ไฟล์เดียวกันหรือเลขอ้างอิงเดียวกันอนุมัติซ้ำไม่ได้ · ปฏิเสธได้ · ปลอม slip_hash ไม่ได้ ✓' else E'\n[106] FAIL' || bad end;

  -- [107] รูปพาร์ทเนอร์ (20261223000001): อัปโหลดก่อนยืนยันตัวตนได้เฉพาะชื่อ partner-* ของตัวเอง ไม่เกิน 32 · รูปที่ใช้อยู่ลบเองไม่ได้ · แอดมินเอาออกได้
  bad := '';
  declare u7 uuid := gen_random_uuid(); u8 uuid := gen_random_uuid(); pp bigint; f text[]; k int;
  begin
    insert into auth.users (id, email) values (u7, 'pp107@example.test'), (u8, 'pq107@example.test');
    update public.profiles set terms_accepted_at = now(), birth_date = '2000-01-01' where id in (u7, u8);
    update public.app_settings set partner_signup_open = true, partner_services_closed = '{}', partner_zones_closed = '{}';
    f := array(select u7 || '/partner-1734567890123-' || g || '.jpg' from generate_series(0, 4) g);
    execute format(as_user, u7); execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner) select 'room-photos', x, u7 from unnest(f) x;
    foreach tx in array array[u7 || '/12-1734567890123-0.jpg', u8 || '/partner-1734567890123-0.jpg', u7 || '/partner-1734567890123-0.svg', u7 || '/partner-x-0.jpg'] loop
      begin insert into storage.objects (bucket_id, name, owner) values ('room-photos', tx, u7); bad := bad || ' [อัปโหลดได้: ' || tx || ']';
      exception when others then null; end;
    end loop;
    begin perform public.apply_service_partner('clean', 'รูปเกิน', null, null, array['ขามเรียง'], '0811111111', null, true, null, f[1:5]); bad := bad || ' [ผลงาน 5 รูปได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'ใส่รูปผลงานได้ไม่เกิน 4%' then bad := bad || ' [5 รูป: ' || e || ']'; end if; end;
    begin perform public.apply_service_partner('clean', 'รูปซ้ำ', null, null, array['ขามเรียง'], '0811111111', null, true, f[1], f[1:2]); bad := bad || ' [รูปซ้ำได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'รูปไม่ถูกต้อง%' then bad := bad || ' [ซ้ำ: ' || e || ']'; end if; end;
    begin perform public.apply_service_partner('clean', 'ไม่มีไฟล์', null, null, array['ขามเรียง'], '0811111111', null, true, u7 || '/partner-1734567899999-0.jpg'); bad := bad || ' [ไฟล์ไม่มีจริงได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'รูปไม่ถูกต้อง%' then bad := bad || ' [ไม่มีไฟล์: ' || e || ']'; end if; end;
    pp := public.apply_service_partner('clean', 'มีรูป', null, null, array['ขามเรียง'], '0811111111', null, true, f[1], f[2:4]);
    if public.apply_service_partner('laundry', 'ไม่มีรูป', null, null, array['ขามเรียง'], '0811111111', null, true) is null then bad := bad || ' [แบบไม่มีรูปสมัครไม่ได้]'; end if;
    delete from storage.objects where bucket_id = 'room-photos' and name = f[1]; get diagnostics k = row_count;
    if k <> 0 then bad := bad || ' [เจ้าของลบรูปที่ใช้อยู่ได้]'; end if;
    delete from storage.objects where bucket_id = 'room-photos' and name = f[5]; get diagnostics k = row_count;
    if k <> 1 then bad := bad || ' [ลบรูปที่ไม่ได้ใช้ไม่ได้]'; end if;
    insert into storage.objects (bucket_id, name, owner) select 'room-photos', u7 || '/partner-' || (1834567890123 + g) || '-0.jpg', u7 from generate_series(1, 28) g;
    begin insert into storage.objects (bucket_id, name, owner) values ('room-photos', u7 || '/partner-1934567890123-0.jpg', u7); bad := bad || ' [เกิน 32 รูปได้]';
    exception when others then null; end;
    begin perform public.admin_remove_partner_photo(pp, f[1]); bad := bad || ' [ผู้ใช้เรียกเอารูปออกแบบแอดมินได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'เฉพาะแอดมิน%' then bad := bad || ' [' || e || ']'; end if; end;
    execute 'reset role'; execute format(as_user, u8); execute 'set local role authenticated';
    begin perform public.apply_service_partner('clean', 'ขโมยรูป', null, null, array['ขามเรียง'], '0811111111', null, true, f[1]); bad := bad || ' [ใช้รูปคนอื่นได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'รูปไม่ถูกต้อง%' then bad := bad || ' [รูปคนอื่น: ' || e || ']'; end if; end;
    if exists (select 1 from public.service_partners where id = pp) then bad := bad || ' [เห็นใบสมัครที่รอตรวจ]'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    execute 'set local role authenticated';
    if (select cardinality(q.work_photos) from public.admin_service_partner_accounts() q where q.id = pp) <> 3 then bad := bad || ' [แอดมินไม่เห็นรูป]'; end if;
    if public.admin_export_user(u7) #>> '{service_partners,0,shop_photo}' is distinct from f[1] then bad := bad || ' [ไฟล์ PDPA ไม่มีข้อมูลพาร์ทเนอร์]'; end if;
    perform public.admin_remove_partner_photo(pp, f[1]); perform public.admin_remove_partner_photo(pp, f[2]);
    delete from storage.objects where bucket_id = 'room-photos' and name = f[1]; get diagnostics k = row_count;
    if k <> 1 then bad := bad || ' [แอดมินลบไฟล์รูปไม่ได้]'; end if;
    execute 'reset role';
    if not exists (select 1 from public.service_partners where id = pp and shop_photo is null and work_photos = f[3:4]) then bad := bad || ' [เอารูปออกไม่ถูก]'; end if;
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']'; execute 'reset role';
  end;
  msg := msg || case when bad = '' then E'\n[107] รูปพาร์ทเนอร์: อัปโหลดก่อนยืนยันตัวตนได้เฉพาะ partner-* ของตัวเอง ≤ 32 · ผลงาน ≤ 4 · ใช้รูปคนอื่น/รูปที่ไม่มีไม่ได้ · รูปที่ใช้อยู่เจ้าของลบไม่ได้ · แอดมินเอาออกได้ ✓' else E'\n[107] FAIL รูปพาร์ทเนอร์' || bad end;

  -- [108] จำนวนคนออนไลน์
  bad := '';
  begin
    delete from public.online_visitors;
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7"}', true);
    execute 'set local role anon';
    if public.online_ping(gen_random_uuid()) <> 1 then bad := bad || ' [คนแรกไม่ใช่ 1]'; end if;
    if public.online_ping('00000000-0000-4000-8000-000000000001') <> 2 or public.online_ping('00000000-0000-4000-8000-000000000001') <> 2 then bad := bad || ' [คนเดิมนับซ้ำ]'; end if;
    if public.online_ping(null) <> 2 then bad := bad || ' [null ถูกนับ]'; end if;
    begin perform 1 from public.online_visitors; bad := bad || ' [อ่านตารางตรงได้]'; exception when insufficient_privilege then null; end;
    perform public.online_ping(gen_random_uuid()) from generate_series(1, 150);
    if public.online_ping(null) <> 100 then bad := bad || ' [ปั่นตัวเลขจาก IP เดียวเกิน 100 ได้]'; end if;
    perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8::1"}', true);
    if public.online_ping(gen_random_uuid()) <> 101 then bad := bad || ' [IP อื่นถูกกันไปด้วย]'; end if;
    perform set_config('request.headers', '{"cf-connecting-ip":"xx"}', true);
    if public.online_ping(gen_random_uuid()) <> 102 then bad := bad || ' [IP อ่านไม่ได้แล้วพัง]'; end if;
    execute 'reset role';
    update public.online_visitors set seen_at = now() - interval '3 minutes' where id <> '00000000-0000-4000-8000-000000000001';
    if public.online_ping(null) <> 1 then bad := bad || ' [คนที่ออกไปแล้วยังนับ]'; end if;
    update public.online_visitors set seen_at = now() - interval '3 minutes';
    if public.online_ping('00000000-0000-4000-8000-000000000001') <> 1 then bad := bad || ' [คนกลับมาไม่ถูกนับ]'; end if;
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']'; execute 'reset role';
  end;
  perform set_config('request.headers', '', true);
  msg := msg || case when bad = '' then E'\n[108] จำนวนคนออนไลน์: นับถูก ไม่ซ้ำ ปั่นไม่ได้ อ่านตารางตรงไม่ได้ ✓' else E'\n[108] FAIL คนออนไลน์:' || bad end;

  -- [109] กดพร้อมกัน: คำสั่งที่มีเพดานต้องเข้าคิวต่อผู้ใช้ และตารางกันแถวรอตรวจซ้ำ
  bad := '';
  select coalesce(string_agg(' [' || x || ' ไม่เข้าคิว]', ''), '') into bad
  from unnest(array['create_request', 'submit_payment', 'submit_verification', 'apply_service_partner', 'open_dispute',
    'report_post', 'guard_support_rate', 'guard_favorites_limit', 'guard_photo_insert']) x
  where not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = x
    and prosrc ~ '^\s*(declare.*?)?\nbegin\n  perform pg_advisory_xact_lock\(hashtextextended\(''horpak:user:');
  if (select count(*) from pg_indexes where schemaname = 'public' and indexname in ('payments_one_pending', 'verifications_one_pending') and indexdef like '%UNIQUE%') <> 2 then
    bad := bad || ' [ไม่มีตัวกันแถวซ้ำ]'; end if;
  msg := msg || case when bad = '' then E'\n[109] กดพร้อมกัน: เข้าคิวต่อผู้ใช้ครบ กันแถวรอตรวจซ้ำ ✓' else E'\n[109] FAIL กดพร้อมกัน:' || bad end;

  -- [110] my_bookings: ผู้จองเห็นการจองของตัวเองครบทุกสถานะ แม้ประกาศถูกปิด ถูกซ่อน หรือไม่ได้ยืนยันสถานะห้อง · คนอื่นไม่เห็น
  bad := '';
  declare u110 uuid := gen_random_uuid(); p110 bigint; ra bigint; q110 public.requests; b record;
  begin
    insert into auth.users (id, email, aud, role) values (u110, 't-u110@example.test', 'authenticated', 'authenticated');
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
      values (o, 'rent', 'mu', 'ขามเรียง', 'หอทดสอบ110', 'x', 18, 7) returning id into p110;
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (p110, 'B110', 1, true, 3000, 3000) returning id into ra;
    execute 'reset role';
    execute format(as_user, u110); execute 'set local role authenticated';
    q110 := public.create_request(ra, 'สิบ', '0866666110', 'line110');
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
    perform public.booking_record_slip(u110, q110.id, u110 || '/s110.jpg', true, 'TX110AAAA', q110.student_fee, null);
    execute 'reset role';
    foreach tx in array array['ปกติ', 'ปิด', 'ซ่อน', 'ไม่ยืนยัน'] loop
      update public.posts set status = case when tx = 'ปิด' then 'closed' else 'active' end, admin_hidden = (tx = 'ซ่อน'),
        status_confirmed_at = now() - case when tx = 'ไม่ยืนยัน' then interval '30 days' else interval '0' end where id = p110;
      execute format(as_user, u110); execute 'set local role authenticated';
      select * into b from public.my_bookings();
      if b.id is distinct from q110.id or b.dorm_name <> 'หอทดสอบ110' or b.room_no <> 'B110' or b.status <> 'open' or b.discount_code is null
         or b.owner_id <> o or b.poster_name <> 'สมพร ใจดี' then bad := bad || format(' [%s: ข้อมูลไม่ครบ %s]', tx, b); end if;
      if b.post_visible is distinct from (tx = 'ปกติ') then bad := bad || format(' [%s: post_visible=%s]', tx, b.post_visible); end if;
      if (select count(*) from public.my_bookings('stpay')) <> 0 or (select count(*) from public.my_bookings('open')) <> 1 then bad := bad || format(' [%s: กรองสถานะผิด]', tx); end if;
      select * into c from public.get_request_contact(q110.id);
      if c.phone is distinct from '0811111111' then bad := bad || format(' [%s: ดูเบอร์เจ้าของไม่ได้]', tx); end if;
      execute 'reset role';
    end loop;
    execute format(as_user, s2); execute 'set local role authenticated';
    if exists (select 1 from public.my_bookings() where id = q110.id) then bad := bad || ' [คนอื่นเห็นการจอง]'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    begin perform public.my_bookings(); bad := bad || ' [anon เรียกได้]'; exception when insufficient_privilege then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    msg := msg || case when bad = '' then E'\n[110] my_bookings: ประกาศปิด/ถูกซ่อน/ไม่ยืนยันสถานะ ผู้จองยังเห็นการจองและเบอร์เจ้าของ · คนอื่น/anon ไม่เห็น ✓' else E'\n[110] FAIL' || bad end;

    -- [111] reopen_post: เจ้าของเปิดประกาศที่ปิดกลับมาได้ · คนอื่น/ถูกทีมงานซ่อน/ยังไม่ยืนยันตัวตน/ถูกระงับ/เปิดอยู่แล้ว ไม่ได้
    bad := '';
    update public.posts set status = 'closed', status_confirmed_at = now() - interval '30 days' where id = p110;
    execute format(as_user, s2); execute 'set local role authenticated';
    begin perform public.reopen_post(p110); bad := bad || ' [คนอื่นเปิดได้]'; exception when others then
      get stacked diagnostics e = message_text; if e <> 'ไม่พบประกาศที่ปิดอยู่' then bad := bad || ' [คนอื่น: ' || e || ']'; end if; end;
    execute 'reset role';
    update public.posts set admin_hidden = true where id = p110;
    execute format(as_user, o); execute 'set local role authenticated';
    begin perform public.reopen_post(p110); bad := bad || ' [ถูกซ่อนแต่เปิดได้]'; exception when others then
      get stacked diagnostics e = message_text; if e not like 'ประกาศนี้ถูกทีมงานซ่อน%' then bad := bad || ' [ถูกซ่อน: ' || e || ']'; end if; end;
    execute 'reset role';
    update public.posts set admin_hidden = false where id = p110; update public.profiles set verify_status = 'rejected' where id = o;
    execute format(as_user, o); execute 'set local role authenticated';
    begin perform public.reopen_post(p110); bad := bad || ' [ไม่ยืนยันตัวตนแต่เปิดได้]'; exception when others then
      get stacked diagnostics e = message_text; if e <> 'ต้องยืนยันตัวตนก่อนเปิดประกาศ' then bad := bad || ' [ไม่ยืนยันตัวตน: ' || e || ']'; end if; end;
    execute 'reset role';
    update public.profiles set verify_status = 'approved' where id = o;
    execute format(as_user, o); execute 'set local role authenticated';
    begin perform public.reopen_post(p110); bad := bad || ' [ไม่มีรูปแต่เปิดได้]'; exception when others then
      get stacked diagnostics e = message_text; if e not like 'ประกาศนี้ยังไม่มีห้องหรือรูป%' then bad := bad || ' [ไม่มีรูป: ' || e || ']'; end if; end;
    insert into public.post_photos (post_id, path, sort) values (p110, o || '/p110.jpg', 0);
    execute 'reset role';
    update public.profiles set banned_at = now() where id = o;
    execute format(as_user, o); execute 'set local role authenticated';
    begin perform public.reopen_post(p110); bad := bad || ' [ถูกระงับแต่เปิดได้]'; exception when others then
      get stacked diagnostics e = message_text; if e not like 'บัญชีของคุณถูกระงับ%' then bad := bad || ' [ถูกระงับ: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    update public.profiles set banned_at = null where id = o;
    execute format(as_user, o); execute 'set local role authenticated';
    perform public.reopen_post(p110);
    begin perform public.reopen_post(p110); bad := bad || ' [เปิดซ้ำได้]'; exception when others then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
    if not exists (select 1 from public.posts where id = p110) then bad := bad || ' [เปิดแล้วคนทั่วไปยังไม่เห็น]'; end if;
    begin perform public.reopen_post(p110); bad := bad || ' [anon เรียกได้]'; exception when insufficient_privilege then null; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    if (select status from public.requests where id = q110.id) <> 'open' then bad := bad || ' [การจองเดิมหาย]'; end if;
  end;
  msg := msg || case when bad = '' then E'\n[111] reopen_post: เจ้าของเปิดกลับได้และขึ้นเว็บทันที · คนอื่น/ถูกซ่อน/ไม่ยืนยันตัวตน/ถูกระงับ/ไม่มีรูป/anon ทำไม่ได้ ✓' else E'\n[111] FAIL' || bad end;

  -- [112] สิทธิ์เขียนตรงเข้าตารางของผู้ใช้ที่ล็อกอิน = เท่าที่หน้าเว็บใช้จริงเท่านั้น · เพิ่มตารางใหม่ที่ให้เขียนต้องแก้รายการนี้ด้วย
  select string_agg(x, ' ' order by x) into tx from (
    select g.table_name || ':' || lower(left(g.privilege_type, 3)) x from information_schema.role_table_grants g
    where g.table_schema = 'public' and g.grantee in ('authenticated', 'anon', 'PUBLIC') and g.privilege_type <> 'SELECT'
    union select g.table_name || ':' || lower(left(g.privilege_type, 3)) from information_schema.role_column_grants g
    where g.table_schema = 'public' and g.grantee in ('authenticated', 'anon', 'PUBLIC') and g.privilege_type <> 'SELECT') y;
  h := 'blocked_terms:del blocked_terms:ins blocked_terms:upd favorites:del favorites:ins post_photos:del post_photos:ins posts:ins posts:upd profiles:upd rooms:ins rooms:upd support_messages:ins';
  msg := msg || case when tx = h then E'\n[112] สิทธิ์เขียนตรงเข้าตารางมีเท่าที่หน้าเว็บใช้ ✓' else E'\n[112] FAIL สิทธิ์เขียนไม่ตรงรายการ: ' || coalesce(tx, '-') end;

  -- [113] แอดมินแก้ช่องสิทธิ์/สถานะตรงเข้าตารางไม่ได้ (ต้องผ่านฟังก์ชันที่บันทึกประวัติ) · แก้ชื่อตามบัตรและเนื้อหาประกาศได้
  -- ประกาศใหม่สำหรับ [113]–[115] (ประกาศชุดแรกถูกลบไปในข้อก่อนหน้า)
  bad := '';
  execute format(as_user, o); execute 'set local role authenticated';
  insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
    values (o, 'rent', 'mu', 'ขามเรียง', 'หอทดสอบ113', 'x', 18, 7) returning id into pid;
  insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'A113', 1, true, 3000, 3000) returning id into r1;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'set local role authenticated';
  foreach tx in array array['role = ''admin''', 'verify_status = ''pending''', 'verify_reason = ''x''', 'verify_code = ''x''', 'banned_at = now()', 'ban_reason = ''x''', 'bill_until = now()', 'created_at = now() - interval ''9 days'''] loop
    begin execute format('update public.profiles set %s where id = %L', tx, s1); bad := bad || format(' [profiles %s]', tx);
    exception when others then get stacked diagnostics e = message_text; if e <> 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้' then bad := bad || format(' [profiles %s: %s]', tx, e); end if; end;
  end loop;
  foreach tx in array array['status = ''closed''', 'admin_hidden = true', 'owner_id = ' || quote_literal(s1), 'has_document = true', 'poster_name = ''x''', 'kind = ''house'''] loop
    begin execute format('update public.posts set %s where id = %s', tx, pid); bad := bad || format(' [posts %s]', tx);
    exception when others then get stacked diagnostics e = message_text; if e not like 'แก้ไขสถานะประกาศได้ผ่านปุ่ม%' then bad := bad || format(' [posts %s: %s]', tx, e); end if; end;
  end loop;
  begin update public.rooms set status = 'rented' where id = r1; get diagnostics n = row_count;
    bad := bad || format(' [rooms.status %s แถว]', n);
  exception when others then get stacked diagnostics e = message_text; if e not like 'เปลี่ยนสถานะห้องผ่านปุ่ม%' then bad := bad || ' [rooms: ' || e || ']'; end if; end;
  update public.posts set status_confirmed_at = now() + interval '9 years', perk = 'แอดมินแก้ของแถม' where id = pid; get diagnostics n = row_count;
  if n <> 1 or (select status_confirmed_at from public.posts where id = pid) > now() + interval '1 day' then bad := bad || ' [แก้เนื้อหาไม่ได้ หรือเลื่อนวันยืนยันได้]'; end if;
  update public.profiles set verified_name = 'สมพร ใจดีมาก' where id = o; get diagnostics n = row_count;
  if n <> 1 or (select poster_name from public.posts where id = pid) <> 'สมพร ใจดีมาก' then bad := bad || ' [แก้ชื่อตามบัตรไม่ได้]'; end if;
  begin perform public.admin_set_role(s1, null); bad := bad || ' [admin_set_role(null) ได้]';
  exception when others then get stacked diagnostics e = message_text; if e <> 'สิทธิ์ไม่ถูกต้อง' then bad := bad || ' [admin_set_role(null): ' || e || ']'; end if; end;
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  begin update public.profiles set verified_name = 'ปลอมชื่อ' where id = o; bad := bad || ' [ผู้ใช้แก้ชื่อตามบัตรเองได้]';
  exception when others then get stacked diagnostics e = message_text; if e <> 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้' then bad := bad || ' [ชื่อตามบัตร: ' || e || ']'; end if; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  msg := msg || case when bad = '' then E'\n[113] แอดมินแก้สิทธิ์/สถานะตรงเข้าตารางไม่ได้ แก้ชื่อตามบัตรและเนื้อหาประกาศได้ ✓' else E'\n[113] FAIL' || bad end;

  -- [114] เพดานต่อวัน: แก้ข้อมูลส่วนตัว 100 ครั้ง · เปลี่ยนสถานะห้อง 1,000 ครั้ง · ระบบและแอดมินไม่ติดเพดาน
  bad := '';
  declare u114 uuid := gen_random_uuid(); ra bigint;
  begin
    insert into auth.users (id, email, aud, role) values (u114, 't-u114@example.test', 'authenticated', 'authenticated');
    execute format(as_user, u114); execute 'set local role authenticated';
    for i in 1..100 loop update public.profiles set nickname = 'ชื่อ' || i where id = u114; end loop;
    update public.profiles set nickname = 'ชื่อ100' where id = u114;   -- ค่าเดิม ไม่นับ
    begin update public.profiles set nickname = 'ชื่อ101' where id = u114; bad := bad || ' [แก้ครั้งที่ 101 ได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'แก้ข้อมูลส่วนตัวได้สูงสุด 100%' then bad := bad || ' [โปรไฟล์: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true); execute 'set local role authenticated';
    update public.profiles set nickname = 'แอดมินแก้ให้' where id = u114;
    execute 'reset role';
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'L114', 1, true, 3000, 3000) returning id into ra;
    perform public.set_room_status(ra, 'rented'); perform public.set_room_status(ra, 'available');
    execute 'reset role';
    if (select hits from public.rate_limits where key = 'room_status:' || o) is distinct from (select count(*)::int from public.room_status_log where changed_by = o and actor = 'owner' and changed_at > now() - interval '1 day') then bad := bad || ' [นับไม่ตรงกับประวัติ]'; end if;
    update public.rate_limits set hits = 1000 where key = 'room_status:' || o;
    execute format(as_user, o); execute 'set local role authenticated';
    begin perform public.set_room_status(ra, 'rented'); bad := bad || ' [เปลี่ยนครั้งที่ 1,001 ได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'เปลี่ยนสถานะห้องได้สูงสุด 1,000%' then bad := bad || ' [ห้อง: ' || e || ']'; end if; end;
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true); execute 'set local role authenticated';
    perform public.set_room_status(ra, 'rented');
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    delete from public.rate_limits where key = 'room_status:' || o;
  exception when others then get stacked diagnostics e = message_text; execute 'reset role'; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[114] เพดานต่อวัน: โปรไฟล์ 100 ครั้ง สถานะห้อง 1,000 ครั้ง · แอดมินไม่ติดเพดาน ✓' else E'\n[114] FAIL' || bad end;

  -- [115] ชื่อยาว (บัญชี Google) สมัครได้ · บัญชีที่ถูกระงับ: เปิดกระดิ่งได้ แต่รายงาน/แก้โปรไฟล์ไม่ได้ · ส่งสลิปที่ไม่มีไฟล์จริงไม่ได้
  bad := '';
  declare u115 uuid := gen_random_uuid(); ra bigint; q115 public.requests; seen timestamptz;
  begin
    insert into auth.users (id, email, aud, role, raw_user_meta_data) values (u115, 't-u115@example.test', 'authenticated', 'authenticated', jsonb_build_object('full_name', repeat('ก', 200)));
    if (select length(nickname) from public.profiles where id = u115) is distinct from 120 then bad := bad || ' [ชื่อ 200 ตัวสมัครไม่ได้หรือไม่ถูกตัดเหลือ 120]'; end if;
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, 'S115', 1, true, 3000, 3000) returning id into ra;
    execute 'reset role';
    execute format(as_user, u115); execute 'set local role authenticated';
    q115 := public.create_request(ra, 'สิบห้า', '0866666115', 'line115');
    begin perform public.submit_payment('booking_fee', q115.id, u115 || '/no-file.jpg', 'x'); bad := bad || ' [สลิปไม่มีไฟล์ส่งได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'ไฟล์สลิปไม่ถูกต้อง%' then bad := bad || ' [สลิป: ' || e || ']'; end if; end;
    begin perform public.submit_payment(null, q115.id, u115 || '/no-file.jpg', 'x'); bad := bad || ' [p_kind ว่างส่งได้]'; exception when others then null; end;
    execute 'reset role';
    update public.profiles set banned_at = now(), notif_seen_at = now() - interval '1 day' where id = u115;
    execute format(as_user, u115); execute 'set local role authenticated';
    perform public.notif_mark_seen();
    begin perform public.report_post(pid, 'spam'); bad := bad || ' [ถูกระงับแต่รายงานได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'บัญชีของคุณถูกระงับ%' then bad := bad || ' [รายงาน: ' || e || ']'; end if; end;
    begin update public.profiles set nickname = 'x', notif_seen_at = now() where id = u115; bad := bad || ' [ถูกระงับแต่แก้ชื่อได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'บัญชีของคุณถูกระงับ%' then bad := bad || ' [แก้ชื่อ: ' || e || ']'; end if; end;
    execute 'reset role';
    select notif_seen_at into seen from public.profiles where id = u115;
    if seen is distinct from now() then bad := bad || ' [ถูกระงับแล้วจุดแดงไม่หาย]'; end if;
    perform set_config('request.jwt.claims', '', true);
  exception when others then get stacked diagnostics e = message_text; execute 'reset role'; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[115] ชื่อยาวสมัครได้ · บัญชีถูกระงับอ่านแจ้งเตือนได้แต่รายงาน/แก้โปรไฟล์ไม่ได้ · สลิปต้องมีไฟล์จริง ✓' else E'\n[115] FAIL' || bad end;

  -- [116] ทุกคอลัมน์ที่อ้างถึงตารางอื่นมีดัชนี · ฟังก์ชันเก่าที่เลิกใช้ถูกลบแล้ว
  select coalesce(string_agg(format(' [%s ไม่มีดัชนี]', conname), ''), '') into bad from pg_constraint k
  where contype = 'f' and connamespace = 'public'::regnamespace
    and not exists (select 1 from pg_index i where i.indrelid = k.conrelid and i.indkey[0] = k.conkey[1] and i.indpred is null);
  select bad || coalesce(string_agg(format(' [%s ยังอยู่]', proname), ''), '') into bad from pg_proc
  where pronamespace = 'public'::regnamespace and proname in ('booked_room_ids', 'business_deadline', 'submit_review');
  msg := msg || case when bad = '' then E'\n[116] ดัชนีของคอลัมน์อ้างอิงครบ · ฟังก์ชันที่เลิกใช้ถูกลบ ✓' else E'\n[116] FAIL' || bad end;

  -- [117] ไฟล์ส่วนบุคคลที่ส่งไม่สำเร็จ (ไม่ผูกกับรายการไหน) ถูกลบเมื่อครบ 7 วัน · ไฟล์ที่ใช้อยู่ ไฟล์ใหม่ และรูปห้อง ไม่ถูกแตะ
  bad := '';
  declare u117 uuid := gen_random_uuid(); got text;
  begin
    insert into auth.users (id, email, aud, role) values (u117, 't-u117@example.test', 'authenticated', 'authenticated');
    insert into storage.objects (bucket_id, name, created_at) values
      ('id-verification', u117 || '/card-old.jpg', now() - interval '8 days'), ('slips', u117 || '/slip-old.jpg', now() - interval '8 days'),
      ('id-verification', u117 || '/card-new.jpg', now() - interval '6 days'), ('room-photos', u117 || '/room-old.jpg', now() - interval '8 days'),
      ('id-verification', u117 || '/card-used.jpg', now() - interval '8 days'), ('id-verification', u117 || '/selfie-used.jpg', now() - interval '8 days'),
      ('id-verification', u117 || '/doc-used.jpg', now() - interval '8 days'), ('slips', u117 || '/slip-used.jpg', now() - interval '8 days');
    insert into public.verifications (user_id, kind, full_name, phone, line_id, code, card_path, selfie_path, doc_path, status)
      values (u117, 'resale', 'ทดสอบ ไฟล์', '0811111117', 'line117', 'HP-1117', u117 || '/card-used.jpg', u117 || '/selfie-used.jpg', u117 || '/doc-used.jpg', 'pending');
    insert into public.payments (payer_id, kind, amount, ref, slip_path) values (u117, 'booking_fee', 90, 'x117', u117 || '/slip-used.jpg');
    select string_agg(split_part(path, '/', 2) || ':' || ref_kind, ',' order by path) into got from public.pdpa_due_files() where path like u117 || '/%';
    if got is distinct from 'card-old.jpg:orphan,slip-old.jpg:orphan' then bad := bad || ' [ไฟล์ที่ต้องลบ: ' || coalesce(got, 'ไม่มี') || ']'; end if;
    perform public.pdpa_mark_purged('[{"ref_kind":"orphan","ref_id":null}]');
    if (select detail ->> 'orphans' from public.admin_log where action = 'pdpa_purge' order by id desc limit 1) is distinct from '1' then bad := bad || ' [ประวัติไม่นับไฟล์ค้าง]'; end if;
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[117] รูปบัตร/สลิปที่ส่งไม่สำเร็จถูกลบเมื่อครบ 7 วัน · ไฟล์ที่ใช้อยู่และไฟล์ใหม่ไม่ถูกแตะ ✓' else E'\n[117] FAIL' || bad end;


  -- [118] SlipOK ตรวจไม่ได้ชั่วคราว: ตั้งเวลาตรวจซ้ำ → หยิบเมื่อถึงเวลา → ผ่านแล้วอนุมัติใบเดิม · ครบ 5 ครั้งหยุด · ผู้ใช้เรียกเองไม่ได้
  --       โอนแล้วแต่หมดเวลา: ส่งสลิปให้ทีมงานตรวจได้ · ทีมงานไม่อนุมัติ → ผู้จองได้แจ้งเตือนพร้อมเหตุผล
  bad := '';
  declare u118 uuid := gen_random_uuid(); w118 uuid := gen_random_uuid(); p118 bigint; ra bigint; rb bigint; rc bigint;
    qa public.requests; qb public.requests; qc public.requests; at timestamptz; k record; pa bigint; pb bigint;
    as_adm text := 'select set_config(''request.jwt.claims'', json_build_object(''sub'', %L, ''role'', ''authenticated'', ''aal'', ''aal2'')::text, true)';
  begin
    insert into auth.users (id, email, aud, role) values (u118, 't-u118@example.test', 'authenticated', 'authenticated'), (w118, 't-w118@example.test', 'authenticated', 'authenticated');
    execute format(as_user, o); execute 'set local role authenticated';
    insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
      values (o, 'rent', 'mu', 'ขามเรียง', 'หอทดสอบ118', 'x', 18, 7) returning id into p118;
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (p118, 'C1', 1, true, 3000, 3000) returning id into ra;
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (p118, 'C2', 1, true, 3000, 3000) returning id into rb;
    insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (p118, 'C3', 1, true, 3000, 3000) returning id into rc;
    execute 'reset role';
    insert into storage.objects (bucket_id, name) select 'slips', u118 || '/s118-' || g || '.jpg' from generate_series(1, 5) g;
    execute format(as_user, u118); execute 'set local role authenticated';
    qa := public.create_request(ra, 'สิบแปด', '0866666118', 'line118');
    qb := public.create_request(rb, 'สิบแปด', '0866666118', 'line118');
    begin perform public.slip_recheck_claim(5); bad := bad || ' [ผู้ใช้หยิบสลิปตรวจซ้ำได้]'; exception when insufficient_privilege then null; end;
    begin perform public.slip_recheck_set(1, '{}', 1); bad := bad || ' [ผู้ใช้ตั้งเวลาตรวจซ้ำได้]'; exception when insufficient_privilege then null; end;
    begin update public.payments set recheck_at = now() where payer_id = u118; bad := bad || ' [ผู้ใช้แก้เวลาตรวจซ้ำได้]'; exception when insufficient_privilege then null; end;
    execute 'reset role';

    -- ธนาคารช้า 8 นาที → ยังไม่ถึงเวลา ไม่หยิบ → ถึงเวลา หยิบได้ครั้งเดียว (รอบต่อไปอีก 10 นาที)
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
    res := public.booking_record_slip(u118, qa.id, u118 || '/s118-1.jpg', false, null, null, '{"note":"ธนาคารช้า"}');
    pa := (res ->> 'payment_id')::bigint;
    at := public.slip_recheck_set(pa, '{"note":"ธนาคารกรุงเทพส่งข้อมูลช้า"}', 8);
    if at is distinct from now() + interval '8 minutes' then bad := bad || format(' [เวลาตรวจซ้ำ %s]', at); end if;
    if (select count(*) from public.slip_recheck_claim(5) x where x.payment_id = pa) <> 0 then bad := bad || ' [ยังไม่ถึงเวลาแต่หยิบ]'; end if;
    update public.payments set recheck_at = now() - interval '1 second' where id = pa;
    select * into k from public.slip_recheck_claim(5) x where x.payment_id = pa;
    if k.payment_id is null or k.payer_id <> u118 or k.request_id <> qa.id or k.slip_path <> u118 || '/s118-1.jpg' or k.amount <> qa.student_fee or k.tries <> 1 then bad := bad || format(' [หยิบได้ข้อมูลผิด %s]', k); end if;
    if (select recheck_at from public.payments where id = pa) is distinct from now() + interval '10 minutes' then bad := bad || ' [ไม่เลื่อนเวลาออกตอนหยิบ]'; end if;
    if (select count(*) from public.slip_recheck_claim(5) x where x.payment_id = pa) <> 0 then bad := bad || ' [หยิบซ้ำทันที]'; end if;
    -- ตรวจซ้ำผ่าน → อนุมัติใบเดิม ไม่มีใบใหม่
    res := public.booking_record_slip(u118, qa.id, u118 || '/s118-1.jpg', true, 'TX118A', qa.student_fee, '{"transRef":"TX118A"}');
    if res ->> 'status' <> 'open' or (res ->> 'payment_id')::bigint <> pa then bad := bad || format(' [ตรวจซ้ำผ่านได้ %s]', res); end if;
    if (select count(*) from public.payments where request_id = qa.id) <> 1 then bad := bad || ' [มีใบเพิ่ม]'; end if;
    if not exists (select 1 from public.payments where id = pa and status = 'approved' and verified_by = 'slipok' and slip_trans_ref = 'TX118A' and recheck_at is null)
      then bad := bad || ' [ใบเดิมไม่ถูกอนุมัติ]'; end if;
    if public.slip_recheck_set(pa, '{"note":"x"}', 5) is not null or (select slip_check ->> 'note' from public.payments where id = pa) is not null then bad := bad || ' [แก้ใบที่ตัดสินแล้วได้]'; end if;

    -- ครบ 5 ครั้ง → เลิกตรวจซ้ำ รอทีมงาน พร้อมบอกว่าตรวจครบแล้ว
    res := public.booking_record_slip(u118, qb.id, u118 || '/s118-2.jpg', false, null, null, '{"note":"ช้า"}');
    pb := (res ->> 'payment_id')::bigint;
    for i in 1..5 loop
      perform public.slip_recheck_set(pb, '{"note":"ช้า"}', 1);
      update public.payments set recheck_at = now() where id = pb;
      if (select x.tries from public.slip_recheck_claim(5) x where x.payment_id = pb) is distinct from i then bad := bad || format(' [ครั้งที่ %s นับผิด]', i); end if;
    end loop;
    if (select recheck_at from public.payments where id = pb) is not null then bad := bad || ' [ครั้งที่ 5 ยังตั้งเวลาต่อ]'; end if;
    if public.slip_recheck_set(pb, '{"note":"ช้า"}', 1) is not null then bad := bad || ' [เกิน 5 ครั้งยังตั้งเวลาได้]'; end if;
    if (select slip_check ->> 'note' from public.payments where id = pb) is distinct from 'ช้า · ตรวจซ้ำครบ 5 ครั้งแล้ว' then bad := bad || ' [ไม่บอกว่าตรวจครบแล้ว]'; end if;
    execute 'reset role';

    -- ทีมงานไม่อนุมัติ → ผู้จองได้แจ้งเตือนพร้อมเหตุผล
    execute format(as_adm, a); execute 'set local role authenticated';
    perform public.admin_review_payment(pb, false, 'รูปไม่ชัด อ่านยอดไม่ได้');
    execute 'reset role';
    if (select count(*) from public.notifications where user_id = u118 and title = 'สลิปไม่ผ่านการตรวจ · หอทดสอบ118 ห้อง C2' and body like 'เหตุผล: รูปไม่ชัด อ่านยอดไม่ได้%HS' || qb.id and link = '/mine') <> 1
      then bad := bad || ' [ไม่ได้แจ้งเหตุผลสลิปไม่ผ่าน]'; end if;

    -- หมดเวลาแล้วแต่โอนไปแล้ว: แจ้งเตือนบอกให้แนบสลิป · ส่งให้ทีมงานได้ · อนุมัติแล้วห้องยังว่าง = จองสำเร็จ
    update public.requests set student_deadline = now() - interval '1 minute' where id = qb.id;
    perform public.expire_due();
    if (select status || '/' || expire_reason from public.requests where id = qb.id) is distinct from 'expired/student' then bad := bad || ' [ไม่หมดเวลา]'; end if;
    if not exists (select 1 from public.notifications where user_id = u118 and title like 'หมดเวลาชำระค่าจอง%C2' and body like '%แนบสลิปได้ที่หน้าการจองของฉัน') then bad := bad || ' [แจ้งหมดเวลาไม่บอกเรื่องสลิป]'; end if;
    execute format(as_user, u118); execute 'set local role authenticated';
    pay := public.submit_payment('booking_fee', qb.id, u118 || '/s118-3.jpg', 'HS' || qb.id);
    execute 'reset role';
    execute format(as_adm, a); execute 'set local role authenticated';
    perform public.admin_review_payment(pay.id, true, null, 'TX118B');
    execute 'reset role';
    if (select status from public.requests where id = qb.id) <> 'open' then bad := bad || ' [สลิปส่งช้า ห้องว่าง แต่จองไม่ได้]'; end if;

    -- หมดเวลาแล้วห้องถูกคนอื่นจองไป: ผู้จองได้ข้อความให้ขอคืนเงิน · ส่งสลิปซ้ำอีกไม่ได้
    execute format(as_user, u118); execute 'set local role authenticated'; qc := public.create_request(rc, 'สิบแปด', '0866666118', 'line118'); execute 'reset role';
    update public.requests set student_deadline = now() - interval '1 minute' where id = qc.id; perform public.expire_due();
    execute format(as_user, w118); execute 'set local role authenticated'; perform public.create_request(rc, 'คนอื่น', '0866666119', 'line119'); execute 'reset role';
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true); execute 'set local role service_role';
    res := public.booking_record_slip(u118, qc.id, u118 || '/s118-4.jpg', false, null, null, '{"note":"ช้า"}');
    execute 'reset role';
    if (select status from public.requests where room_id = rc and student_id = w118) <> 'stpay' then bad := bad || ' [สลิปที่ส่งช้าแย่งห้อง]'; end if;
    execute format(as_adm, a); execute 'set local role authenticated';
    perform public.admin_review_payment((res ->> 'payment_id')::bigint, true, null, 'TX118C');
    execute 'reset role';
    if (select status from public.requests where id = qc.id) <> 'expired' or not exists (select 1 from public.support_messages where user_id = u118 and from_admin and body like '%ห้องนี้ไม่ว่างแล้ว%')
      then bad := bad || ' [ห้องไม่ว่างแต่ไม่แจ้งให้ขอคืนเงิน]'; end if;
    execute format(as_user, u118); execute 'set local role authenticated';
    begin perform public.submit_payment('booking_fee', qc.id, u118 || '/s118-5.jpg', 'x'); bad := bad || ' [ชำระแล้วยังส่งสลิปซ้ำได้]';
    exception when others then get stacked diagnostics e = message_text; if e not like 'การจองนี้ชำระแล้ว%' then bad := bad || ' [ส่งซ้ำ: ' || e || ']'; end if; end;
    execute 'reset role';
    if (select count(*) from cron.job where jobname = 'horpak-slip-recheck' and schedule = '* * * * *' and command like '%/functions/v1/slip%' and command like '%recheck_at <= now()%') <> 1 then bad := bad || ' [ไม่มีตัวตั้งเวลา]'; end if;
    perform set_config('request.jwt.claims', '', true);
  exception when others then get stacked diagnostics e = message_text; execute 'reset role'; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[118] สลิปที่ธนาคารส่งข้อมูลช้าตรวจซ้ำเอง (สูงสุด 5 ครั้ง) · โอนแล้วหมดเวลายังส่งสลิปได้ · สลิปไม่ผ่านแจ้งเหตุผลให้ผู้จอง ✓' else E'\n[118] FAIL' || bad end;

  -- [119] ชื่อ-นามสกุลพาร์ทเนอร์บนหน้าบริการเสริม: เฉพาะร้านที่แสดงอยู่และยินยอมให้แสดงชื่อ
  declare u119 uuid := gen_random_uuid(); bad text := ''; e text; py bigint; pn bigint; ph bigint; got bigint[];
  begin
    insert into auth.users (id, email) values (u119, 'pn119@example.test');
    update public.profiles set terms_accepted_at = now(), birth_date = '2000-01-01', verify_status = 'approved', verified_name = 'ทดสอบ หนึ่งเก้า' where id = u119;
    update public.app_settings set partner_signup_open = true, partner_services_closed = '{}', partner_zones_closed = '{}';
    execute format(as_user, u119); execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner) select 'room-photos', u119 || '/partner-1734567890119-' || g || '.jpg', u119 from generate_series(0, 3) g;
    py := public.apply_service_partner('clean', 'ยินยอม', null, null, array['ขามเรียง'], '0811111119', null, true, null, array(select u119 || '/partner-1734567890119-' || g || '.jpg' from generate_series(0, 3) g), true, 'https://www.facebook.com/profile.php?id=100012345678901');
    pn := public.apply_service_partner('laundry', 'ไม่ยินยอมชื่อ', null, null, array['ขามเรียง'], '0811111119', null, true);
    foreach e in array array['https://evil.example/x', 'javascript:alert(1)', 'https://www.facebook.com.evil.example/x', 'https://www.facebook.com/x?next=y'] loop
      begin perform public.apply_service_partner('move', 'ลิงก์ปลอม', null, null, array['ขามเรียง'], '0811111119', null, true, null, '{}', true, e); bad := bad || ' [ลิงก์ปลอมได้: ' || e || ']';
      exception when others then if sqlerrm not like 'ลิงก์ Facebook%' then bad := bad || ' [ลิงก์: ' || sqlerrm || ']'; end if; end;
    end loop;
    ph := public.apply_service_partner('move', 'รอตรวจ', null, null, array['ขามเรียง'], '0811111119', null, true, null, '{}', true);
    execute 'reset role';
    update public.service_partners set review_status = 'approved', active = true where id in (py, pn);
    perform set_config('request.jwt.claims', '', true); execute 'set local role anon';
    got := array(select q.id from public.partner_owner_names() q where q.id in (py, pn, ph));
    if got is distinct from array[py] then bad := bad || ' [แสดงชื่อผิดร้าน]'; end if;
    if (select q.owner_name from public.partner_owner_names() q where q.id = py) is distinct from 'ทดสอบ หนึ่งเก้า' then bad := bad || ' [ชื่อไม่ตรงบัตร]'; end if;
    if (select cardinality(work_photos) from public.service_partners where id = py) is distinct from 4 then bad := bad || ' [ผลงาน 4 รูปไม่ได้]'; end if;
    if (select facebook from public.service_partners where id = py) is distinct from 'https://www.facebook.com/profile.php?id=100012345678901' then bad := bad || ' [ไม่เห็น Facebook]'; end if;
    begin perform name_consent_at from public.service_partners limit 1; bad := bad || ' [คนทั่วไปอ่านเวลายินยอมได้]';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    update public.profiles set banned_at = now() where id = u119;
    execute 'set local role anon';
    if exists (select 1 from public.partner_owner_names() q where q.id = py) then bad := bad || ' [บัญชีถูกระงับยังแสดงชื่อ]'; end if;
    execute 'reset role';
    update public.profiles set banned_at = null where id = u119;
    update public.service_partners set active = false where id = py;
    execute 'set local role anon';
    if exists (select 1 from public.partner_owner_names() q where q.id = py) then bad := bad || ' [ร้านที่ซ่อนยังแสดงชื่อ]'; end if;
    execute 'reset role';
  exception when others then get stacked diagnostics e = message_text; execute 'reset role'; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[119] ชื่อ-นามสกุลพาร์ทเนอร์: เห็นเฉพาะร้านที่แสดงอยู่และยินยอมให้แสดงชื่อ · ซ่อน/ระงับแล้วไม่เห็น · ผลงาน 4 รูป · Facebook รับเฉพาะลิงก์ facebook.com ✓' else E'\n[119] FAIL' || bad end;

  -- [120] แอดมินแก้ข้อมูลพาร์ทเนอร์ที่ลูกค้าเห็นได้ทุกช่อง · คนอื่นแก้ไม่ได้ · ไม่แตะสถานะ/ความยินยอม
  declare u120 uuid := gen_random_uuid(); bad text := ''; e text; p bigint; b public.service_partners; r public.service_partners; c text[];
  begin
    insert into auth.users (id, email) values (u120, 'pe120@example.test');
    update public.profiles set terms_accepted_at = now(), birth_date = '2000-01-01', verify_status = 'approved', verified_name = 'ทดสอบ สองศูนย์' where id = u120;
    update public.app_settings set partner_signup_open = true, partner_services_closed = '{}', partner_zones_closed = '{}';
    execute format(as_user, u120); execute 'set local role authenticated';
    p := public.apply_service_partner('clean', 'เดิม', null, '300', array['ขามเรียง'], '0811111120', null, true);
    begin perform public.admin_edit_service_partner(p, 'clean', 'แฮก', null, null, array['ขามเรียง'], '0811111120', null, null); bad := bad || ' [เจ้าของร้านแก้ผ่านคำสั่งแอดมินได้]';
    exception when others then if sqlerrm not like 'เฉพาะแอดมิน%' then bad := bad || ' [ผู้ใช้: ' || sqlerrm || ']'; end if; end;
    execute 'reset role';
    if has_function_privilege('anon', 'public.admin_edit_service_partner(bigint,text,text,text,text,text[],text,text,text)', 'execute') then bad := bad || ' [anon เรียกได้]'; end if;
    update public.service_partners set review_status = 'approved', active = true where id = p returning * into b;
    execute format(as_adm, a); execute 'set local role authenticated';
    perform public.admin_edit_service_partner(p, 'laundry', ' ใหม่ ', 'ซักด่วน', '400', array['ราชภัฏ', 'ขามเรียง'], '0822222220', '@new120', 'https://www.facebook.com/new120');
    begin perform public.admin_edit_service_partner(p, 'laundry', 'x', null, null, array['ขามเรียง'], null, ' ', 'https://www.facebook.com/x'); bad := bad || ' [ไม่มีเบอร์/LINE ผ่าน]';
    exception when others then if sqlerrm not like 'ใส่เบอร์โทรหรือ LINE%' then bad := bad || ' [ติดต่อ: ' || sqlerrm || ']'; end if; end;
    begin perform public.admin_edit_service_partner(p, 'laundry', 'x', null, null, array['ขามเรียง'], '0822222220', null, 'https://evil.example/x'); bad := bad || ' [ลิงก์ปลอมผ่าน]';
    exception when others then if sqlerrm not like 'ลิงก์ Facebook%' then bad := bad || ' [ลิงก์: ' || sqlerrm || ']'; end if; end;
    execute 'reset role';
    select * into r from public.service_partners where id = p;
    if (r.service, r.name, r.detail, r.price_text, r.phone, r.line_id, r.facebook) is distinct from ('laundry', 'ใหม่', 'ซักด่วน', '400', '0822222220', '@new120', 'https://www.facebook.com/new120')
      or cardinality(r.zones) <> 2 then bad := bad || ' [ค่าไม่ถูกบันทึก]'; end if;
    if (r.active, r.review_status, r.consent_at, r.name_consent_at, r.owner_id) is distinct from (b.active, b.review_status, b.consent_at, b.name_consent_at, b.owner_id) then bad := bad || ' [แตะสถานะ/ความยินยอม]'; end if;
    select array(select jsonb_array_elements_text(l.detail -> 'changed')) into c from public.admin_log l where l.action = 'service_partner_edit' and l.target = 'service_partners:' || p;
    if c is null or not c @> array['phone', 'line_id', 'facebook', 'service', 'zones'] then bad := bad || ' [ไม่บันทึกประวัติ]'; end if;
    if exists (select 1 from public.admin_log l where l.action = 'service_partner_edit' and l.detail::text like '%0822222220%') then bad := bad || ' [ประวัติเก็บเบอร์]'; end if;
  exception when others then get stacked diagnostics e = message_text; execute 'reset role'; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[120] แอดมินแก้ข้อมูลพาร์ทเนอร์ได้ทุกช่อง · คนอื่นแก้ไม่ได้ · สถานะและความยินยอมไม่เปลี่ยน · ประวัติไม่เก็บเบอร์ ✓' else E'\n[120] แก้ข้อมูลพาร์ทเนอร์: FAIL' || bad end;

  -- [121] แก้รูปพาร์ทเนอร์ (20261227000004): เจ้าของแก้ร้านตัวเองได้แม้ปิดรับสมัคร · คนอื่น/ถูกระงับ/ใบสมัครไม่ผ่าน แก้ไม่ได้ · แอดมินเพิ่มให้ได้
  bad := '';
  declare u121 uuid := gen_random_uuid(); v121 uuid := gen_random_uuid(); p bigint; f text[]; g text; old text; k int; r public.service_partners;
    as_adm text := 'select set_config(''request.jwt.claims'', json_build_object(''sub'', %L, ''role'', ''authenticated'', ''aal'', ''aal2'')::text, true)';
  begin
    insert into auth.users (id, email) values (u121, 'pp121@example.test'), (v121, 'pq121@example.test');
    update public.profiles set terms_accepted_at = now(), birth_date = '2000-01-01' where id in (u121, v121);
    update public.app_settings set partner_signup_open = true, partner_services_closed = '{}', partner_zones_closed = '{}';
    f := array(select u121 || '/partner-1734567890121-' || x || '.jpg' from generate_series(0, 7) x);
    g := v121 || '/partner-1734567890121-0.jpg';
    execute format(as_user, v121); execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner) values ('room-photos', g, v121);
    execute 'reset role'; execute format(as_user, u121); execute 'set local role authenticated';
    p := public.apply_service_partner('clean', 'แก้รูป', null, null, array['ขามเรียง'], '0811111121', null, true);
    execute 'reset role';
    update public.app_settings set partner_signup_open = false;
    -- ปิดรับสมัคร: คนไม่มีร้านอัปโหลดไม่ได้ เจ้าของร้านอัปโหลดได้
    execute format(as_user, v121); execute 'set local role authenticated';
    begin insert into storage.objects (bucket_id, name, owner) values ('room-photos', v121 || '/partner-1734567890121-1.jpg', v121); bad := bad || ' [ปิดรับสมัครแล้วคนไม่มีร้านอัปโหลดได้]';
    exception when others then null; end;
    execute 'reset role'; execute format(as_user, u121); execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner) select 'room-photos', x, u121 from unnest(f) x;
    execute 'reset role';
    update public.profiles set verify_status = 'approved', verified_name = 'ทดสอบ 121' where id = u121;
    update public.service_partners set review_status = 'approved', active = true where id = p;
    execute format(as_user, u121); execute 'set local role authenticated';
    if public.add_partner_photo(p, 'shop', f[1]) is not null then bad := bad || ' [รูปแรกคืนรูปเดิม]'; end if;
    old := public.add_partner_photo(p, 'shop', f[2]);
    if old is distinct from f[1] then bad := bad || ' [เปลี่ยนหน้าร้านไม่คืนรูปเดิม]'; end if;
    delete from storage.objects where bucket_id = 'room-photos' and name = f[1]; get diagnostics k = row_count;
    if k <> 1 then bad := bad || ' [ลบไฟล์รูปเดิมไม่ได้]'; end if;
    for i in 3..6 loop perform public.add_partner_photo(p, 'work', f[i]); end loop;
    begin perform public.add_partner_photo(p, 'work', f[7]); bad := bad || ' [ผลงาน 5 รูปได้]';
    exception when others then if sqlerrm not like 'ใส่รูปผลงานได้ไม่เกิน 4%' then bad := bad || ' [5 รูป: ' || sqlerrm || ']'; end if; end;
    foreach old in array array[f[3], f[1], g] loop -- ใช้อยู่แล้ว · ไม่มีไฟล์ · รูปคนอื่น
      begin perform public.add_partner_photo(p, 'shop', old); bad := bad || ' [รูปไม่ถูกต้องผ่าน: ' || old || ']';
      exception when others then if sqlerrm not like 'รูปไม่ถูกต้อง%' then bad := bad || ' [รูป: ' || sqlerrm || ']'; end if; end;
    end loop;
    perform public.remove_my_partner_photo(p, f[3]);
    if (select cardinality(m.work_photos) from public.my_service_partners() m where m.id = p) <> 3 then bad := bad || ' [เจ้าของไม่เห็นรูปล่าสุด]'; end if;
    -- คนอื่น
    execute 'reset role'; execute format(as_user, v121); execute 'set local role authenticated';
    begin perform public.add_partner_photo(p, 'work', f[7]); bad := bad || ' [คนอื่นเพิ่มรูปได้]';
    exception when others then if sqlerrm not like 'ไม่พบร้านนี้%' then bad := bad || ' [คนอื่น: ' || sqlerrm || ']'; end if; end;
    begin perform public.remove_my_partner_photo(p, f[4]); bad := bad || ' [คนอื่นลบรูปได้]';
    exception when others then if sqlerrm not like 'ไม่พบรูปนี้%' then bad := bad || ' [คนอื่นลบ: ' || sqlerrm || ']'; end if; end;
    execute 'reset role';
    if has_function_privilege('anon', 'public.add_partner_photo(bigint,text,text)', 'execute') or has_function_privilege('anon', 'public.remove_my_partner_photo(bigint,text)', 'execute')
      or has_function_privilege('anon', 'public.my_service_partners()', 'execute') or has_function_privilege('anon', 'public.admin_service_partner_accounts()', 'execute') then bad := bad || ' [anon เรียกได้]'; end if;
    -- แอดมินเพิ่มรูปให้ (ไฟล์อยู่ในโฟลเดอร์เจ้าของ) มีประวัติ และไม่นับเป็นเจ้าของแก้
    update public.service_partners set photos_changed_at = '2026-01-01' where id = p;
    execute format(as_adm, a); execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner) values ('room-photos', u121 || '/partner-1734567899121-0.jpg', a);
    perform public.add_partner_photo(p, 'work', u121 || '/partner-1734567899121-0.jpg');
    if (select q.photos_changed_at from public.admin_service_partner_accounts() q where q.id = p) is distinct from '2026-01-01'::timestamptz then bad := bad || ' [แอดมินแก้แล้วนับเป็นเจ้าของ]'; end if;
    execute 'reset role';
    if not exists (select 1 from public.admin_log l where l.action = 'service_partner_photo_add' and l.target = 'service_partners:' || p) then bad := bad || ' [ไม่บันทึกประวัติแอดมิน]'; end if;
    select * into r from public.service_partners where id = p;
    if r.shop_photo is distinct from f[2] or r.work_photos is distinct from f[4:6] || (u121 || '/partner-1734567899121-0.jpg') then bad := bad || ' [รูปไม่ตรง]'; end if;
    if not r.active or r.review_status <> 'approved' then bad := bad || ' [สถานะเปลี่ยน]'; end if;
    -- ไม่ผ่าน / ถูกระงับ
    update public.service_partners set review_status = 'rejected', active = false where id = p;
    execute format(as_user, u121); execute 'set local role authenticated';
    begin perform public.add_partner_photo(p, 'shop', f[7]); bad := bad || ' [ใบสมัครไม่ผ่านแก้ได้]';
    exception when others then if sqlerrm not like 'ใบสมัครนี้ไม่ผ่าน%' then bad := bad || ' [ไม่ผ่าน: ' || sqlerrm || ']'; end if; end;
    execute 'reset role';
    update public.service_partners set review_status = 'approved' where id = p;
    update public.profiles set banned_at = now() where id = u121;
    execute format(as_user, u121); execute 'set local role authenticated';
    begin perform public.add_partner_photo(p, 'shop', f[7]); bad := bad || ' [ถูกระงับเพิ่มได้]';
    exception when others then if sqlerrm not like 'บัญชีถูกระงับ%' then bad := bad || ' [ระงับ: ' || sqlerrm || ']'; end if; end;
    begin perform public.remove_my_partner_photo(p, f[2]); bad := bad || ' [ถูกระงับลบได้]';
    exception when others then if sqlerrm not like 'บัญชีถูกระงับ%' then bad := bad || ' [ระงับลบ: ' || sqlerrm || ']'; end if; end;
    execute 'reset role';
  exception when others then get stacked diagnostics e = message_text; execute 'reset role'; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[121] แก้รูปพาร์ทเนอร์: เจ้าของแก้ร้านตัวเองได้ คนอื่น/ถูกระงับ/ไม่ผ่าน แก้ไม่ได้ · แอดมินเพิ่มให้ได้ มีประวัติ ✓' else E'\n[121] FAIL แก้รูปพาร์ทเนอร์' || bad end;

  -- [122] แนบไฟล์ในแชตทีมงาน: เจ้าของแนบไฟล์ตัวเองได้ · ไฟล์คนอื่น/ไม่มีจริง/ซ้ำ/ผิดชื่อไม่ได้ · คนอื่นเปิดไม่ได้ · แอดมินต้องบันทึกก่อนเปิด · ครบ 180 วันลบ
  bad := '';
  declare u122 uuid := gen_random_uuid(); v122 uuid := gen_random_uuid(); f1 text; f2 text; k int; got text; mid bigint;
    as_adm text := 'select set_config(''request.jwt.claims'', json_build_object(''sub'', %L, ''role'', ''authenticated'', ''aal'', ''aal2'')::text, true)';
  begin
    insert into auth.users (id, email, aud, role) values (u122, 't-u122@example.test', 'authenticated', 'authenticated'), (v122, 't-v122@example.test', 'authenticated', 'authenticated');
    f1 := u122 || '/chat-1734567890122-abc123.jpg'; f2 := v122 || '/chat-1734567890122-abc123.jpg';
    insert into storage.objects (bucket_id, name, owner) values ('chat-files', f2, v122);
    execute format(as_user, u122); execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner) values ('chat-files', f1, u122);
    insert into public.support_messages (user_id, body, file_path, file_purged_at) values (u122, 'ส่งรูปภาพ', f1, now()) returning id into mid;
    if (select file_purged_at from public.support_messages where id = mid) is not null then bad := bad || ' [ตั้งเวลาลบเองได้]'; end if;
    foreach tx in array array[f1, f2, u122 || '/chat-1734567890199-zzz999.jpg', u122 || '/booking-1-1734567890123.jpg'] loop
      begin insert into public.support_messages (user_id, body, file_path) values (u122, 'x', tx); bad := bad || ' [แนบได้: ' || split_part(tx, '/', 2) || ']';
      exception when others then null; end;
    end loop;
    foreach tx in array array[u122 || '/staff-1734567890122-abc123.jpg', v122 || '/chat-1734567890122-zzz123.jpg', u122 || '/chat-1734567890122-abc123.html', u122 || '/x.pdf'] loop
      begin insert into storage.objects (bucket_id, name, owner) values ('chat-files', tx, u122); bad := bad || ' [ลูกค้าอัปโหลดได้: ' || split_part(tx, '/', 2) || ']';
      exception when insufficient_privilege then null; end;
    end loop;
    insert into storage.objects (bucket_id, name, owner) values ('chat-files', u122 || '/chat-1734567890122-doc123.pdf', u122);
    execute 'reset role'; execute format(as_user, v122); execute 'set local role authenticated';
    select count(*) into k from storage.objects where name = f1; if k <> 0 then bad := bad || ' [คนอื่นเปิดรูปได้]'; end if;
    execute 'reset role'; execute format(as_adm, a); execute 'set local role authenticated';
    select count(*) into k from storage.objects where name = f1; if k <> 0 then bad := bad || ' [แอดมินเปิดได้โดยไม่บันทึก]'; end if;
    perform public.admin_open_file('chat-files', f1, 'แชต');
    select count(*) into k from storage.objects where name = f1; if k <> 1 then bad := bad || ' [แอดมินบันทึกแล้วยังเปิดไม่ได้]'; end if;
    -- ทีมงานส่งไฟล์ให้ลูกค้า: ลูกค้าคนนั้นเปิดได้ คนอื่นเปิดไม่ได้ · ใช้ไฟล์ของลูกค้าคนอื่นไม่ได้
    f2 := u122 || '/staff-1734567890122-pdf123.pdf';
    insert into storage.objects (bucket_id, name, owner) values ('chat-files', f2, a);
    begin perform public.admin_reply_support(v122, 'x', f2); bad := bad || ' [ส่งไฟล์ข้ามลูกค้าได้]'; exception when others then null; end;
    perform public.admin_reply_support(u122, '', f2);
    if not exists (select 1 from public.support_messages where file_path = f2 and from_admin and body = 'ส่งไฟล์แนบ') then bad := bad || ' [ทีมงานส่งไฟล์ไม่ได้]'; end if;
    execute 'reset role'; execute format(as_user, v122); execute 'set local role authenticated';
    select count(*) into k from storage.objects where name = f2; if k <> 0 then bad := bad || ' [คนอื่นเปิดไฟล์ทีมงานได้]'; end if;
    execute 'reset role'; execute format(as_user, u122); execute 'set local role authenticated';
    select count(*) into k from storage.objects where name = f2; if k <> 1 then bad := bad || ' [ลูกค้าเปิดไฟล์ทีมงานไม่ได้]'; end if;
    execute 'reset role'; execute format(as_adm, a); execute 'set local role authenticated';
    if not (public.admin_export_user(u122) -> 'support_messages') @> jsonb_build_array(jsonb_build_object('file_path', f1)) then bad := bad || ' [ส่งออกไม่มีรูป]'; end if;
    execute 'reset role';
    update storage.objects set created_at = now() - interval '200 days' where name = f1;
    if exists (select 1 from public.pdpa_due_files() where path = f1) then bad := bad || ' [รูปที่ใช้อยู่ถูกนับว่าต้องลบ]'; end if;
    update public.support_messages set created_at = now() - interval '181 days' where id = mid;
    select string_agg(ref_kind, ',') into got from public.pdpa_due_files() where path = f1;
    if got is distinct from 'chat' then bad := bad || ' [ครบกำหนด: ' || coalesce(got, 'ไม่มี') || ']'; end if;
    perform public.pdpa_mark_purged(jsonb_build_array(jsonb_build_object('ref_kind', 'chat', 'ref_id', mid)));
    if not exists (select 1 from public.support_messages where id = mid and file_path is null and file_purged_at is not null) then bad := bad || ' [ไม่บันทึกว่าลบแล้ว]'; end if;
    insert into storage.objects (bucket_id, name, owner) select 'chat-files', u122 || '/chat-1734567890122-cap' || lpad(g::text, 4, '0') || '.jpg', u122 from generate_series(1, 51) g;
    insert into public.support_messages (user_id, body, file_path, created_at) select u122, 'x', u122 || '/chat-1734567890122-cap' || lpad(g::text, 4, '0') || '.jpg', now() from generate_series(1, 29) g;
    update public.support_messages set created_at = now() - interval '2 days' where user_id = u122;
    insert into public.support_messages (user_id, body, file_path) select u122, 'x', u122 || '/chat-1734567890122-cap' || lpad(g::text, 4, '0') || '.jpg' from generate_series(30, 50) g;
    begin insert into public.support_messages (user_id, body, file_path) values (u122, 'x', u122 || '/chat-1734567890122-cap0051.jpg'); bad := bad || ' [เกิน 50 ไฟล์ได้]';
    exception when others then if sqlerrm not like 'แนบไฟล์ในแชตได้สูงสุด%' then bad := bad || ' [เพดาน: ' || sqlerrm || ']'; end if; end;
  exception when others then get stacked diagnostics e = message_text; execute 'reset role'; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[122] แนบไฟล์ในแชต: เฉพาะไฟล์ตัวเองที่อัปโหลดแล้ว คนอื่นเปิดไม่ได้ แอดมินต้องบันทึกก่อน ไม่เกิน 50 ไฟล์ ครบ 180 วันลบ ✓' else E'\n[122] FAIL' || bad end;

  -- [123] บัญชีรับเงินคืน: เลขผิด/ธนาคารแปลก/ไม่มีชื่อไม่ผ่าน · ตัดขีดให้ · คนอื่นอ่านไม่ได้ · ครบ 180 วันหลังปิดเรื่องหรือบัญชีถูกลบ เลขหายไป
  bad := '';
  declare u123 uuid := gen_random_uuid(); v123 uuid := gen_random_uuid(); pp bigint; dd bigint; j jsonb; d public.disputes; k int; sl text;
    as_adm text := 'select set_config(''request.jwt.claims'', json_build_object(''sub'', %L, ''role'', ''authenticated'', ''aal'', ''aal2'')::text, true)';
  begin
    insert into auth.users (id, email, aud, role) values (u123, 't-u123@example.test', 'authenticated', 'authenticated'), (v123, 't-v123@example.test', 'authenticated', 'authenticated');
    insert into public.payments (payer_id, kind, amount, ref, slip_path, status, reviewed_at) values (u123, 'booking_fee', 90, 'x123', u123 || '/s123.jpg', 'approved', now()) returning id into pp;
    execute format(as_user, u123); execute 'set local role authenticated';
    foreach j in array array['{"bank":"xx","account":"1234567890","name":"เอ บี"}', '{"bank":"kbank","account":"12345","name":"เอ บี"}', '{"bank":"promptpay","account":"1234567890","name":"เอ บี"}',
      '{"bank":"kbank","account":"12345678ab","name":"เอ บี"}', '{"bank":"kbank","account":"1234567890","name":" "}', '{}']::jsonb[] loop
      begin perform public.open_dispute(pp, 'refund', '', 'room_taken', j); bad := bad || ' [ผ่าน: ' || j::text || ']'; exit;
      exception when others then if sqlstate <> 'P0001' then bad := bad || ' [' || sqlerrm || ']'; end if; end;
    end loop;
    dd := public.open_dispute(pp, 'refund', '', 'room_taken', '{"bank":"kbank","account":"123-4 56789-0","name":" เอ บี "}');
    select * into d from public.disputes where id = dd;
    if (d.refund_bank, d.refund_account, d.refund_name) is distinct from ('kbank'::text, '1234567890'::text, 'เอ บี'::text) then bad := bad || ' [เก็บไม่ตรง]'; end if;
    execute 'reset role'; execute format(as_user, v123); execute 'set local role authenticated';
    select count(*) into k from public.disputes where id = dd; if k <> 0 then bad := bad || ' [คนอื่นอ่านได้]'; end if;
    execute 'reset role';
    if has_function_privilege('anon', 'public.open_dispute(bigint,text,text,text,jsonb)', 'execute') then bad := bad || ' [anon เรียกได้]'; end if;
    -- คืนเงินด้วยสลิป: ไม่มีทั้งสลิปและเลข / สลิปคนอื่น / ยังไม่อัปโหลด ไม่ผ่าน · ผ่านแล้วสลิปไปอยู่ในแชตลูกค้า
    sl := u123 || '/staff-1734567890123-slip01.jpg';
    execute format(as_adm, a); execute 'set local role authenticated';
    insert into storage.objects (bucket_id, name, owner) values ('chat-files', v123 || '/staff-1734567890123-slip01.jpg', a);
    foreach tx in array array['', v123 || '/staff-1734567890123-slip01.jpg', sl] loop
      begin perform public.admin_update_dispute(dd, 'refunded', '', 90, null, tx); bad := bad || ' [คืนเงินผ่านด้วยสลิป: ' || tx || ']'; exit;
      exception when others then if sqlstate <> 'P0001' then bad := bad || ' [' || sqlerrm || ']'; end if; end;
    end loop;
    insert into storage.objects (bucket_id, name, owner) values ('chat-files', sl, a);
    perform public.admin_update_dispute(dd, 'refunded', '', 90, null, sl);
    execute 'reset role';
    if not exists (select 1 from public.disputes where id = dd and status = 'refunded' and refund_slip = sl and refund_ref is null)
      or (select refunded_amount from public.payments where id = pp) <> 90
      or not exists (select 1 from public.support_messages where user_id = u123 and from_admin and file_path = sl and body like 'ทีมงานโอนเงินคืนให้แล้ว 90 บาท%') then bad := bad || ' [บันทึกคืนเงินด้วยสลิปไม่ครบ]'; end if;
    perform public.pdpa_mark_purged(jsonb_build_array(jsonb_build_object('ref_kind', 'chat', 'ref_id', (select id from public.support_messages where file_path = sl))));
    if (select refund_slip from public.disputes where id = dd) is not null then bad := bad || ' [ลบสลิปแล้วยังอ้างถึง]'; end if;
    update public.disputes set status = 'closed', resolved_at = now() - interval '179 days' where id = dd;
    perform public.pdpa_mark_purged('[]');
    if (select refund_account from public.disputes where id = dd) is null then bad := bad || ' [ลบก่อนกำหนด]'; end if;
    update public.disputes set resolved_at = now() - interval '181 days' where id = dd;
    perform public.pdpa_mark_purged('[]');
    if (select num_nonnulls(refund_bank, refund_account, refund_name) from public.disputes where id = dd) <> 0 then bad := bad || ' [ครบกำหนดไม่ลบ]'; end if;
    update public.disputes set refund_bank = 'kbank', refund_account = '1234567890', refund_name = 'เอ บี' where id = dd;
    delete from auth.users where id = u123;
    select * into d from public.disputes where id = dd;
    if d.id is null or d.opened_by is not null or d.refund_account is not null or d.refund_name is not null then bad := bad || ' [ลบบัญชีแล้วเลขยังอยู่]'; end if;
  exception when others then get stacked diagnostics e = message_text; execute 'reset role'; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[123] บัญชีรับเงินคืนและสลิปโอนคืน: ตรวจเลข ชื่อ และเจ้าของสลิป คนอื่นอ่านไม่ได้ ลบเมื่อครบ 180 วันหรือบัญชีถูกลบ ✓' else E'\n[123] FAIL' || bad end;

  -- [124] Google Sheets: รหัสผิดไม่ได้อะไร · แท็บยืนยันตัวตนไม่มีชื่อจริง เบอร์ เหตุผล แต่ยังครบ 8 คอลัมน์ · ผู้ใช้เรียกตรงและอ่านแฮชไม่ได้
  bad := '';
  declare u124 uuid := gen_random_uuid(); vid bigint; tk text := repeat('k', 43); res text; ln text; tab text; r124 text;
  begin
    insert into auth.users (id, email, aud, role) values (u124, 't-u124@example.test', 'authenticated', 'authenticated');
    insert into public.sheet_feed_key (token_hash) values (encode(extensions.digest(tk, 'sha256'), 'hex'))
      on conflict (id) do update set token_hash = excluded.token_hash;
    insert into public.verifications (user_id, kind, full_name, phone, line_id, code, status, reason, reviewed_at)
      values (u124, 'rent', 'ชื่อจริงลับ124', '0891240124', 'line124', 'C124', 'rejected', 'เหตุผลลับ124', now()) returning id into vid;
    if public.sheet_feed(repeat('x', 43), 'verifications') is not null or public.sheet_feed(null, 'verifications') is not null then bad := bad || ' [รหัสผิดได้ข้อมูล]'; end if;
    res := public.sheet_feed(tk, 'verifications');
    select l into ln from regexp_split_to_table(res, E'\n') l where l like '"' || vid || '",%';
    if ln is null or ln not like '%"ไม่ผ่าน"%' then bad := bad || ' [ไม่มีแถวของคำขอ]'; end if;
    if array_length(string_to_array(ln, '","'), 1) is distinct from 8 then bad := bad || ' [จำนวนคอลัมน์เปลี่ยน]'; end if;
    foreach tab in array array['bookings', 'complaints', 'verifications', 'users'] loop
      res := public.sheet_feed(tk, tab);
      if res is null then bad := bad || ' [รหัสถูกแต่ไม่ได้ข้อมูล: ' || tab || ']'; end if;
      if res ~ 'ลับ124' or regexp_replace(res, '[^0-9]', '', 'g') like '%0891240124%' then bad := bad || ' [มีข้อมูลส่วนบุคคล: ' || tab || ']'; end if;
    end loop;
    foreach r124 in array array['anon', 'authenticated'] loop
      if has_function_privilege(r124, 'public.sheet_feed(text,text)', 'execute') then bad := bad || ' [' || r124 || ' เรียกได้]'; end if;
      if has_table_privilege(r124, 'public.sheet_feed_key', 'select') then bad := bad || ' [' || r124 || ' อ่านแฮชได้]'; end if;
    end loop;
  exception when others then get stacked diagnostics e = message_text; bad := bad || ' [ล้ม: ' || e || ']';
  end;
  msg := msg || case when bad = '' then E'\n[124] Google Sheets: รหัสผิดไม่ได้ข้อมูล ไม่ส่งชื่อจริง เบอร์ และเหตุผล ผู้ใช้เรียกตรงไม่ได้ ✓' else E'\n[124] FAIL' || bad end;

  raise exception 'ROLLBACK-TEST-RESULT%', msg;
end $$;
