-- =====================================================================
-- กระดิ่งแจ้งเตือน (ทุกบัญชี)
--   * แจ้งเตือนรายคน (user_id) — ระบบสร้างให้อัตโนมัติ เช่น จองสำเร็จ มีคนจองห้อง ห้องเต็มคืนเงิน ผลยืนยันตัวตน
--   * แจ้งเตือนกลุ่ม (user_id = null) — แอดมินส่ง ข่าวสาร / อัปเดต / ประกาศ ถึงทุกคน หรือเฉพาะกลุ่ม
-- อ่านแล้ว = เปิดกระดิ่งหลังเวลาที่แจ้ง (profiles.notif_seen_at) จึงไม่ต้องเก็บสถานะอ่านทีละแถว
-- =====================================================================
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete cascade,      -- null = ส่งถึงกลุ่ม (audience)
  audience text not null default 'user' check (audience in ('user', 'all', 'seeker', 'seller')),
  kind text not null check (kind in ('booking', 'system', 'admin', 'news', 'update')),
  title text not null check (length(title) between 1 and 120),
  body text check (length(body) <= 1000),
  link text check (link is null or (link ~ '^/[^/\\]' and length(link) <= 300)),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((audience = 'user') = (user_id is not null))
);
create index on public.notifications (user_id, created_at desc);
create index on public.notifications (audience, created_at desc) where user_id is null;
alter table public.notifications enable row level security;

alter table public.profiles add column if not exists notif_seen_at timestamptz not null default now();

-- เห็นของตัวเอง + ประกาศกลุ่มที่ตรงประเภทบัญชี (หาห้อง / คนลงประกาศ) · แอดมินเห็นทั้งหมด
create or replace function public.notif_visible(n public.notifications)
returns boolean language sql stable security definer set search_path = '' as $$
  select n.user_id = auth.uid()
    or (n.user_id is null and (n.audience = 'all'
        or (n.audience = 'seeker' and coalesce((select account_type from public.profiles where id = auth.uid()), 'seeker') = 'seeker')
        or (n.audience = 'seller' and (select account_type from public.profiles where id = auth.uid()) in ('owner', 'resale'))));
$$;
revoke execute on function public.notif_visible(public.notifications) from public, anon;
grant execute on function public.notif_visible(public.notifications) to authenticated;
create policy "notifications: own or audience" on public.notifications for select to authenticated
  using ((select public.is_admin()) or public.notif_visible(notifications));
revoke all on public.notifications from anon, public;
grant select on public.notifications to authenticated;

-- จำนวนที่ยังไม่อ่าน (ตัวเลขบนกระดิ่ง)
create or replace function public.notif_unread()
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.notifications n
  where public.notif_visible(n) and n.created_at > (select notif_seen_at from public.profiles where id = auth.uid());
$$;
revoke execute on function public.notif_unread() from public, anon;
grant execute on function public.notif_unread() to authenticated;

-- เปิดกระดิ่งแล้ว = อ่านทั้งหมด
create or replace function public.notif_mark_seen()
returns void language sql security definer set search_path = '' as $$
  update public.profiles set notif_seen_at = now() where id = auth.uid();
$$;
revoke execute on function public.notif_mark_seen() from public, anon;
grant execute on function public.notif_mark_seen() to authenticated;

-- ระบบสร้างแจ้งเตือนรายคน (ใช้ภายใน)
create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text default null, p_link text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, audience, kind, title, body, link)
  select p_user, 'user', p_kind, left(p_title, 120), left(p_body, 1000), p_link where p_user is not null;
$$;
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;

-- แอดมินส่งข่าวสาร / อัปเดต / ประกาศ
create or replace function public.admin_send_notification(p_kind text, p_title text, p_body text, p_link text, p_audience text, p_user uuid default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare nid bigint;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  if p_kind not in ('admin', 'news', 'update') then raise exception 'เลือกประเภทแจ้งเตือน'; end if;
  if p_audience not in ('all', 'seeker', 'seller', 'user') then raise exception 'เลือกผู้รับ'; end if;
  if p_audience = 'user' and p_user is null then raise exception 'ไม่พบผู้รับ'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'ใส่หัวข้อ'; end if;
  if nullif(trim(p_link), '') is not null and trim(p_link) !~ '^/[^/\\]' then raise exception 'ลิงก์ต้องเป็นหน้าในเว็บ เช่น /?kind=rent'; end if;
  insert into public.notifications (user_id, audience, kind, title, body, link, created_by)
  values (case when p_audience = 'user' then p_user end, p_audience, p_kind, left(trim(p_title), 120),
          nullif(left(trim(p_body), 1000), ''), nullif(trim(p_link), ''), auth.uid())
  returning id into nid;
  perform public.log_admin('notify_send', nid::text, jsonb_build_object('audience', p_audience, 'user', p_user, 'kind', p_kind, 'title', p_title));
  return nid;
end $$;
revoke execute on function public.admin_send_notification(text, text, text, text, text, uuid) from public, anon;
grant execute on function public.admin_send_notification(text, text, text, text, text, uuid) to authenticated;

create or replace function public.admin_delete_notification(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  delete from public.notifications where id = p_id and user_id is null;
  perform public.log_admin('notify_delete', p_id::text, '{}'::jsonb);
end $$;
revoke execute on function public.admin_delete_notification(bigint) from public, anon;
grant execute on function public.admin_delete_notification(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- แจ้งเตือนอัตโนมัติจากระบบ
-- ---------------------------------------------------------------------
-- การจอง: ชำระค่าจองแล้ว (ผู้จอง + เจ้าของโพสต์) · ถูกยกเลิกพร้อมคืนเงิน (ผู้จอง)
create or replace function public.notif_on_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare po public.posts; ro public.rooms; what text;
begin
  if new.status is not distinct from old.status then return new; end if;
  select * into ro from public.rooms where id = new.room_id;
  select * into po from public.posts where id = ro.post_id;
  what := po.dorm_name || ' ห้อง ' || ro.room_no;
  if new.status = 'open' then
    perform public.notify(new.student_id, 'booking', 'จองสำเร็จ · ' || what,
      'ห้องขึ้นติดจองแล้ว ดูเบอร์และ LINE เจ้าของโพสต์ได้เลย รหัสการจอง ' || coalesce(new.discount_code, ''), '/p/' || po.id || '?room=' || ro.id);
    perform public.notify(po.owner_id, 'booking', 'มีคนจอง ' || what,
      'คุณ' || new.nickname || ' ชำระค่าจอง ' || coalesce(new.student_fee, 0) || ' บาทแล้ว ดูเบอร์และ LINE ผู้จองได้ที่ประกาศของฉัน', '/seller');
  elsif new.status = 'expired' and old.status = 'open' and new.discount_code is not null then
    perform public.notify(new.student_id, 'booking', 'การจองถูกยกเลิก · ' || what,
      'ห้องไม่ว่างแล้ว ทีมงานจะคืนค่าจอง ' || coalesce(new.student_fee, 0) || ' บาทเต็มจำนวน', '/mine');
  elsif new.status = 'expired' and old.status = 'stpay' and new.expire_reason = 'student' then
    perform public.notify(new.student_id, 'booking', 'หมดเวลาชำระค่าจอง · ' || what, 'ห้องกลับมาให้คนอื่นจองแล้ว ถ้ายังสนใจกดจองใหม่ได้', '/p/' || po.id || '?room=' || ro.id);
  end if;
  return new;
end $$;
revoke execute on function public.notif_on_request() from public, anon, authenticated;
create trigger requests_notif after update of status on public.requests for each row execute function public.notif_on_request();

-- ยืนยันตัวตน: ผ่าน / ไม่ผ่าน
create or replace function public.notif_on_verification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'approved' then
    perform public.notify(new.user_id, 'system', 'ยืนยันตัวตนผ่านแล้ว', 'ลงประกาศได้เลย ลงฟรี ไม่มีค่าบริการ', '/post/new');
  elsif new.status = 'rejected' then
    perform public.notify(new.user_id, 'system', 'ยืนยันตัวตนไม่ผ่าน', coalesce(new.reason, 'ส่งใหม่ได้ที่หน้ายืนยันตัวตน'), '/verify?kind=' || new.kind);
  end if;
  return new;
end $$;
revoke execute on function public.notif_on_verification() from public, anon, authenticated;
create trigger verifications_notif after update of status on public.verifications for each row execute function public.notif_on_verification();

-- ขอคืนเงิน / ข้อพิพาท: ทีมงานรับเรื่อง / คืนเงินแล้ว / ปิดเรื่อง
create or replace function public.notif_on_dispute()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is not distinct from old.status or new.opened_by is null then return new; end if;
  perform public.notify(new.opened_by, 'system',
    case new.status when 'investigating' then 'ทีมงานรับเรื่องของคุณแล้ว'
                    when 'refunded' then 'คืนเงินแล้ว ' || coalesce(new.refund_amount, 0) || ' บาท'
                    else 'ปิดเรื่องที่แจ้งแล้ว' end,
    coalesce(new.admin_note, 'เรื่องที่ ' || new.id), '/support');
  return new;
end $$;
revoke execute on function public.notif_on_dispute() from public, anon, authenticated;
create trigger disputes_notif after update of status on public.disputes for each row execute function public.notif_on_dispute();

-- ทีมงานตอบข้อความ
create or replace function public.notif_on_support()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.from_admin then
    perform public.notify(new.user_id, 'admin', 'ข้อความจากทีมงาน', left(new.body, 200), '/support');
  end if;
  return new;
end $$;
revoke execute on function public.notif_on_support() from public, anon, authenticated;
create trigger support_notif after insert on public.support_messages for each row execute function public.notif_on_support();
