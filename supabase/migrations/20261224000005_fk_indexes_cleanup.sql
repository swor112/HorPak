-- [1] ดัชนีของคอลัมน์ที่อ้างถึงตารางอื่น (คำแนะนำจากตัวตรวจของ Supabase)
--     requests.room_id / payments.request_id ใช้ทุกครั้งที่เปลี่ยนสถานะห้องและตรวจสลิป · ที่เหลือใช้ตอนลบบัญชี/ลบประกาศ
create index if not exists requests_room_id_idx on public.requests (room_id);
create index if not exists payments_request_id_idx on public.payments (request_id);
create index if not exists payments_post_id_idx on public.payments (post_id);
create index if not exists payments_reviewed_by_idx on public.payments (reviewed_by);
create index if not exists disputes_payment_id_idx on public.disputes (payment_id);
create index if not exists disputes_opened_by_idx on public.disputes (opened_by);
create index if not exists disputes_resolved_by_idx on public.disputes (resolved_by);
create index if not exists slip_checks_request_id_idx on public.slip_checks (request_id);
create index if not exists room_status_log_room_id_idx on public.room_status_log (room_id);
create index if not exists reviews_author_id_idx on public.reviews (author_id);
create index if not exists review_reports_reviewed_by_idx on public.review_reports (reviewed_by);
create index if not exists post_reports_post_id_idx on public.post_reports (post_id);
create index if not exists post_reports_reporter_id_idx on public.post_reports (reporter_id);
create index if not exists post_reports_reviewed_by_idx on public.post_reports (reviewed_by);
create index if not exists verifications_reviewed_by_idx on public.verifications (reviewed_by);
create index if not exists support_messages_admin_id_idx on public.support_messages (admin_id);
create index if not exists notifications_created_by_idx on public.notifications (created_by);
create index if not exists admin_log_actor_id_idx on public.admin_log (actor_id);
create index if not exists profile_changes_changed_by_idx on public.profile_changes (changed_by);
create index if not exists profiles_banned_by_idx on public.profiles (banned_by);
create index if not exists service_partners_consent_by_idx on public.service_partners (consent_by);
create index if not exists site_pages_updated_by_idx on public.site_pages (updated_by);

-- [2] ฟังก์ชันเก่าที่ไม่มีหน้าไหนหรือคำสั่งไหนเรียกแล้ว
drop function if exists public.booked_room_ids();
drop function if exists public.business_deadline(timestamptz, numeric);
drop function if exists public.submit_review(bigint, int, text);   -- ใช้ submit_user_review (รีวิวติดตัวผู้ลงประกาศ)
