-- ภาพรวมแอดมินนับ "บ้านเช่า" (house) ด้วย
--   * posts.active_house = ประกาศบ้านเช่าที่แสดงอยู่ (คู่กับ active_rent / active_resale เดิม)
--   * rooms.avg_rent เดิมนับเฉพาะหอให้เช่า → นับบ้านเช่าด้วย เพราะคิดราคาต่อเดือนเหมือนกัน (ขายต่อสัญญายังไม่นับ)
-- ตัวฟังก์ชันคัดลอกจาก 20261130000003_booking_fee.sql (เวอร์ชันล่าสุด) แก้แค่สองจุดข้างบน
create or replace function public.admin_dashboard(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d int := least(greatest(coalesce(p_days, 30), 1), 365);
  since timestamptz := date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok' - make_interval(days => d - 1);
  prev timestamptz := since - make_interval(days => d);
  r jsonb;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;

  select jsonb_build_object(
    'days', d,
    'since', since,
    'revenue', (select jsonb_build_object(
        'period', coalesce(sum(amount) filter (where reviewed_at >= since), 0),
        'prev', coalesce(sum(amount) filter (where reviewed_at >= prev and reviewed_at < since), 0),
        'all_time', coalesce(sum(amount), 0),
        'booking_fee', coalesce(sum(amount) filter (where reviewed_at >= since and kind = 'booking_fee'), 0),
        'legacy', coalesce(sum(amount) filter (where reviewed_at >= since and kind <> 'booking_fee'), 0),
        'auto', count(*) filter (where reviewed_at >= since and verified_by = 'slipok'),
        'count', count(*) filter (where reviewed_at >= since))
      from public.payments where status = 'approved'),
    'refunds', (select jsonb_build_object(
        'period', coalesce(sum(refunded_amount) filter (where refunded_at >= since), 0),
        'count', count(*) filter (where refunded_at >= since and refunded_amount > 0))
      from public.payments),
    'reports_open', (select count(distinct post_id) from public.post_reports where status = 'open'),
    'disputes_open', (select count(*) from public.disputes where status in ('open', 'investigating')),
    'payments', (select jsonb_build_object(
        'pending', count(*) filter (where status = 'pending'),
        'pending_amount', coalesce(sum(amount) filter (where status = 'pending'), 0),
        'rejected', count(*) filter (where status = 'rejected' and reviewed_at >= since))
      from public.payments),
    'users', (select jsonb_build_object(
        'total', count(*),
        'new', count(*) filter (where created_at >= since),
        'new_prev', count(*) filter (where created_at >= prev and created_at < since),
        'verified', count(*) filter (where verify_status = 'approved'),
        'banned', count(*) filter (where banned_at is not null),
        'admins', count(*) filter (where role = 'admin'))
      from public.profiles),
    'verifications', (select jsonb_build_object(
        'pending', count(*) filter (where status = 'pending'),
        'approved', count(*) filter (where status = 'approved' and reviewed_at >= since),
        'rejected', count(*) filter (where status = 'rejected' and reviewed_at >= since))
      from public.verifications),
    'posts', (select jsonb_build_object(
        'active', count(*) filter (where status = 'active' and not admin_hidden),
        'active_rent', count(*) filter (where status = 'active' and not admin_hidden and kind = 'rent'),
        'active_resale', count(*) filter (where status = 'active' and not admin_hidden and kind = 'resale'),
        'active_house', count(*) filter (where status = 'active' and not admin_hidden and kind = 'house'),
        'system_hidden', count(*) filter (where status = 'hidden' and not admin_hidden),
        'admin_hidden', count(*) filter (where admin_hidden and status <> 'closed'),
        'new', count(*) filter (where created_at >= since),
        'closed', count(*) filter (where status = 'closed'))
      from public.posts),
    'rooms', (select jsonb_build_object(
        'listed', count(*) filter (where p.status = 'active' and not p.admin_hidden),
        'available', count(*) filter (where p.status = 'active' and not p.admin_hidden and ro.status = 'available'),
        'rented', count(*) filter (where ro.status = 'rented'),
        'locked', (select count(*) from public.requests where status in ('wait', 'stpay')),
        'avg_rent', (select round(avg(r2.month_price)) from public.rooms r2 join public.posts p2 on p2.id = r2.post_id
                     where p2.kind in ('rent', 'house') and p2.status = 'active' and not p2.admin_hidden and r2.status = 'available'))
      from public.rooms ro join public.posts p on p.id = ro.post_id),
    'requests', (select jsonb_build_object(
        'new', count(*) filter (where created_at >= since),
        'new_prev', count(*) filter (where created_at >= prev and created_at < since),
        'stpay', count(*) filter (where status = 'stpay'),
        'paid', count(*) filter (where created_at >= since and discount_code is not null),
        'open', count(*) filter (where status = 'open' and created_at >= since),
        'expired_student', count(*) filter (where status = 'expired' and expire_reason = 'student' and created_at >= since),
        'expired_closed', count(*) filter (where status = 'expired' and expire_reason = 'closed' and created_at >= since),
        'cancelled', count(*) filter (where status = 'cancelled' and created_at >= since))
      from public.requests),
    'support', (select jsonb_build_object(
        'unread_users', count(distinct user_id) filter (where not from_admin and not read_by_admin),
        'messages', count(*) filter (where created_at >= since and not from_admin))
      from public.support_messages),
    'reviews', (select jsonb_build_object(
        'count', count(*) filter (where not hidden),
        'avg', round(avg(stars) filter (where not hidden), 2),
        'hidden', count(*) filter (where hidden))
      from public.reviews),
    'top_zones', (select coalesce(jsonb_agg(z order by z.requests desc, z.zone), '[]'::jsonb) from (
        select p.zone, count(*) as requests from public.requests rq
        join public.rooms ro on ro.id = rq.room_id join public.posts p on p.id = ro.post_id
        where rq.created_at >= since group by p.zone order by count(*) desc limit 7) z),
    'daily', (select jsonb_agg(jsonb_build_object(
          'day', to_char(g.day, 'YYYY-MM-DD'),
          'revenue', (select coalesce(sum(amount), 0) from public.payments
                      where status = 'approved' and (reviewed_at at time zone 'Asia/Bangkok')::date = g.day::date),
          'requests', (select count(*) from public.requests where (created_at at time zone 'Asia/Bangkok')::date = g.day::date),
          'users', (select count(*) from public.profiles where (created_at at time zone 'Asia/Bangkok')::date = g.day::date)
        ) order by g.day)
      from generate_series((since at time zone 'Asia/Bangkok')::date, (now() at time zone 'Asia/Bangkok')::date, interval '1 day') as g(day))
  ) into r;
  return r;
end $$;
revoke execute on function public.admin_dashboard(int) from public, anon;
grant execute on function public.admin_dashboard(int) to authenticated;
