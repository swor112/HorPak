-- ทดสอบกติกาค่าจอง 3% และสิทธิ์ในฐานข้อมูลแบบไม่ทิ้งข้อมูล
-- รันใน Supabase SQL Editor: ผลจะออกมาเป็น error "ROLLBACK-TEST-RESULT ..." (ตั้งใจให้ error เพื่อยกเลิกข้อมูลทดสอบทั้งหมด)
-- ทุกบรรทัดต้องมี ✓ หรือค่าตามที่วงเล็บบอก · ถ้าเห็น FAIL แปลว่ามีช่องโหว่
do $$
declare
  a uuid := gen_random_uuid(); o uuid := gen_random_uuid(); s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
  pid bigint; rpid bigint; r1 bigint; r2 bigint; r3 bigint; req public.requests; req2 public.requests; req3 public.requests;
  pay public.payments; res jsonb; n int; msg text := ''; c record; calls0 int; vid_dummy uuid;
  as_user text := 'select set_config(''request.jwt.claims'', json_build_object(''sub'', %L, ''role'', ''authenticated'')::text, true)';
begin
  insert into auth.users (id, email, aud, role) values
    (a, 't-admin@example.test', 'authenticated', 'authenticated'), (o, 't-owner@example.test', 'authenticated', 'authenticated'),
    (s1, 't-s1@example.test', 'authenticated', 'authenticated'), (s2, 't-s2@example.test', 'authenticated', 'authenticated');
  update public.profiles set role = 'admin' where id = a;
  -- เจ้าของหอผ่านการยืนยันตัวตนแล้ว (ขั้นตอนยืนยันตัวตนทดสอบแยก)
  update public.profiles set verify_status = 'approved', verified_name = 'สมพร ใจดี', phone = '0811111111', line_id = 'baansuan' where id = o;

  -- เจ้าของหอโพสต์ 1 โพสต์ 2 ห้อง + ประกาศขายต่อสัญญา 1 ห้อง (ผ่าน RLS จริง)
  execute format(as_user, o); execute 'set local role authenticated';
  insert into public.posts (owner_id, kind, area, zone, dorm_name, poster_name, water_rate, elec_rate)
    values (o, 'rent', 'mu', 'ขามเรียง', 'บ้านสวนแสงจันทร์', 'x', 18, 7) returning id into pid;
  insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, '204', 2, true, 3000, 3000) returning id into r1;
  insert into public.rooms (post_id, room_no, floor, is_air, month_price, deposit) values (pid, '110', 1, false, 2300, 2000) returning id into r2;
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
  update public.requests set status = 'open' where id = req.id;
  get diagnostics n = row_count;
  msg := msg || format(E'\n[6] นักศึกษาแก้สถานะเป็นจองสำเร็จเองได้ %s แถว (ต้องเป็น 0)', n);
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
  msg := msg || format(E'\n[10] แจ้งเจ้าของหอทาง LINE ตอนชำระแล้ว: %s ครั้ง (ต้องเป็น 1)', (select count(*) from net.calls) - calls0);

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

  -- [19] เจ้าของหอแจ้งห้อง 204 เต็ม (ผู้จองไม่ได้ห้อง) → ห้องเต็ม + เปิดเรื่องคืนเงินเต็มจำนวนให้ผู้จอง
  execute format(as_user, o); execute 'set local role authenticated';
  perform public.set_room_status(r1, 'rented', true);
  execute 'reset role';
  select d.kind, d.status, pa.amount into c from public.disputes d join public.payments pa on pa.id = d.payment_id where pa.request_id = req.id;
  msg := msg || format(E'\n[19] ห้องเต็ม: ห้อง %s · คำขอ %s · เรื่อง %s/%s ยอด %s บาท (ต้องเป็น rented · expired · refund/open · 90)',
    (select status from public.rooms where id = r1), (select status from public.requests where id = req.id), c.kind, c.status, c.amount);
  execute format(as_user, s2); execute 'set local role authenticated';
  begin perform public.set_room_status(r1, 'available'); msg := msg || E'\n[19b] FAIL คนอื่นแก้สถานะห้องได้';
  exception when others then msg := msg || E'\n[19b] คนอื่นแก้สถานะห้องไม่ได้ ✓'; end;
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  perform public.set_room_status(r1, 'available');
  execute 'reset role';

  -- [20] จองซ้อน: s2 จอง 204 ที่ว่างแล้ว · s1 โอนช้าของการจองที่หมดเวลา → ห้องไม่ว่าง → คืนเงินอัตโนมัติ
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
  msg := msg || format(E'\n[20] โอนช้าแต่ห้องมีคนจองแล้ว: %s · มีเรื่องคืนเงิน %s (ต้องเป็น refund/true)', res ->> 'status',
    exists (select 1 from public.disputes d join public.payments pa on pa.id = d.payment_id where pa.request_id = req2.id and d.kind = 'refund'));

  -- [20b] ติดจองครบ 48 ชม. แล้วเงียบ → ห้องเต็มเอง · มีเรื่องขอคืนเงินค้าง → ไม่เปลี่ยน
  update public.rooms set reserved_at = now() - interval '49 hours' where id = r2; -- ห้อง 110 ติดจองจาก [15]
  update public.rooms set reserved_at = now() - interval '49 hours' where id = r3; -- ห้องขายต่อ ติดจองจาก [18]
  insert into public.disputes (payment_id, opened_by, kind, detail)
    select id, payer_id, 'refund', 'ไม่พอใจ' from public.payments where request_id = (select id from public.requests where room_id = r3 and status = 'open') and status = 'approved';
  perform public.expire_due();
  msg := msg || format(E'\n[20b] ติดจองครบ 48 ชม.: ห้อง 110 %s · ห้องที่ขอคืนเงินอยู่ %s (ต้องเป็น rented/reserved)',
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
  begin perform public.submit_review(pid, 5, 'ดีมาก'); msg := msg || E'\n[26] FAIL บัญชีที่ไม่เคยจองรีวิวได้';
  exception when others then msg := msg || E'\n[26] บัญชีที่ไม่เคยจอง/ชำระ รีวิวไม่ได้ ✓'; end;
  begin insert into public.reviews (post_id, request_id, author_id, stars, body) values (pid, req.id, vid_dummy, 5, 'x'); msg := msg || E'\n[27] FAIL เขียนรีวิวตรงเข้าตารางได้';
  exception when others then msg := msg || E'\n[27] เขียนรีวิวตรงเข้าตารางไม่ได้ (ต้องผ่านฟังก์ชัน) ✓'; end;
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  begin perform public.submit_review(pid, 5, 'หอเราดีที่สุด'); msg := msg || E'\n[28] FAIL เจ้าของรีวิวโพสต์ตัวเองได้';
  exception when others then msg := msg || E'\n[28] เจ้าของรีวิวโพสต์ตัวเองไม่ได้ ✓'; end;
  execute 'reset role';
  execute format(as_user, s1); execute 'set local role authenticated';
  perform public.submit_review(pid, 4, 'ห้องสะอาด เจ้าของใจดี');
  begin perform public.submit_review(pid, 6, 'x'); msg := msg || E'\n[29] FAIL ให้ 6 ดาวได้';
  exception when others then msg := msg || E'\n[29] ให้ดาวเกิน 5 ไม่ได้ ✓'; end;
  begin perform public.submit_review(pid, 3, 'โทร 0812345678'); msg := msg || E'\n[30] FAIL ใส่เบอร์ในรีวิวได้';
  exception when others then msg := msg || E'\n[30] ใส่เบอร์โทรในรีวิวไม่ได้ ✓'; end;
  execute 'reset role';
  update public.reviews set updated_at = now() - interval '5 minutes' where author_id = s1;
  execute format(as_user, s1); execute 'set local role authenticated';
  perform public.submit_review(pid, 5, 'แก้รีวิว: ดีมาก');
  execute 'reset role';
  select count(*), max(stars) into c from public.reviews where author_id = s1 and post_id = pid;
  msg := msg || format(E'\n[31] ลูกค้ารีวิวแล้วแก้: มี %s รีวิว %s ดาว (ต้องเป็น 1 / 5)', c.count, c.max);

  -- [31a–31f] เจ้าของโพสต์ตอบรีวิว
  msg := msg || format(E'\n[31a] เจ้าของโพสต์ได้แจ้งเตือนรีวิวใหม่ %s รายการ (ต้องเป็น 1)',
    (select count(*) from public.notifications where user_id = o and title like 'มีรีวิวใหม่%'));
  execute format(as_user, s2); execute 'set local role authenticated';
  begin perform public.reply_review((select id from public.reviews where author_id = s1 and post_id = pid), 'ขอบคุณครับ'); msg := msg || E'\n[31b] FAIL คนอื่นตอบรีวิวแทนเจ้าของได้';
  exception when others then msg := msg || E'\n[31b] คนที่ไม่ใช่เจ้าของโพสต์ตอบรีวิวไม่ได้ ✓'; end;
  begin update public.reviews set owner_reply = 'x' where author_id = s1; get diagnostics n = row_count;
    msg := msg || format(E'\n[31c] แก้คำตอบตรงในตาราง %s แถว (ต้องเป็น 0)', n);
  exception when others then msg := msg || E'\n[31c] แก้คำตอบตรงในตารางไม่ได้ ✓'; end;
  execute 'reset role';
  execute format(as_user, o); execute 'set local role authenticated';
  begin perform public.reply_review((select id from public.reviews where author_id = s1 and post_id = pid), 'แอดไลน์ baansuan นะครับ'); msg := msg || E'\n[31d] FAIL ใส่ LINE ในคำตอบได้';
  exception when others then msg := msg || E'\n[31d] ใส่ LINE ในคำตอบรีวิวไม่ได้ ✓'; end;
  perform public.reply_review((select id from public.reviews where author_id = s1 and post_id = pid), 'ขอบคุณที่ใช้บริการครับ');
  execute 'reset role';
  select count(*) into n from public.notifications where user_id = s1 and title = 'เจ้าของประกาศตอบรีวิวของคุณ';
  msg := msg || format(E'\n[31e] เจ้าของตอบรีวิวได้: "%s" · คนเขียนรีวิวได้แจ้งเตือน %s รายการ (ต้องเป็น 1)',
    (select owner_reply from public.reviews where author_id = s1 and post_id = pid), n);
  execute format(as_user, o); execute 'set local role authenticated';
  begin perform public.admin_clear_review_reply((select id from public.reviews where author_id = s1 and post_id = pid)); msg := msg || E'\n[31f] FAIL คนทั่วไปลบคำตอบผ่านฟังก์ชันแอดมินได้';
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

  raise exception 'ROLLBACK-TEST-RESULT%', msg;
end $$;
