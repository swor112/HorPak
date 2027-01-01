-- แท็บ verifications ของ Google Sheets: เลิกส่งชื่อจริง เบอร์โทร และเหตุผล (ข้อความอิสระ อาจมีชื่อคน)
-- ใครมีรหัสใน URL ก็ดึงได้โดยไม่ล็อกอินและไม่มีบันทึกการเปิดดู · ดูชื่อและเบอร์ในหน้าแอดมินแทน
-- ส่งช่องว่างแทนเพื่อให้คอลัมน์ในชีตเดิมไม่เลื่อน
create or replace function public.sheet_feed(p_token text, p_tab text) returns text language plpgsql stable security definer set search_path to '' as $f$
declare d constant text := 'YYYY-MM-DD'; z constant text := 'Asia/Bangkok'; res text;
begin
  if not exists (select 1 from public.sheet_feed_key where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')) then return null; end if;
  if p_tab = 'bookings' then
    select string_agg(l, e'\n' order by o) into res from (
      select l, o from (
        select rq.created_at o, public.sheet_csv(rq.id::text, to_char(rq.created_at at time zone z, d), left(rq.nickname, 40), po.dorm_name, ro.room_no,
          case when ro.id is not null and po.id is not null then public.booking_base_price(po, ro)::text end,
          pa.amount::text, to_char(coalesce(pa.reviewed_at, pa.created_at) at time zone z, d),
          case when rq.status = 'stpay' and exists (select 1 from public.payments w where w.request_id = rq.id and w.status = 'pending') then 'รอตรวจสลิป'
               else case rq.status when 'wait' then 'รอเจ้าของหอ' when 'stpay' then 'รอจ่ายเงิน' when 'open' then 'จองแล้ว' when 'done' then 'เสร็จสิ้น' when 'expired' then 'หมดเวลา' else 'ยกเลิก' end end,
          nullif(pa.refunded_amount, 0)::text, case when pa.refunded_amount > 0 then to_char(pa.refunded_at at time zone z, d) end) l
        from public.requests rq
        left join public.rooms ro on ro.id = rq.room_id left join public.posts po on po.id = ro.post_id
        left join public.payments pa on pa.request_id = rq.id and pa.status = 'approved' and not pa.is_test
        where not exists (select 1 from public.payments t where t.request_id = rq.id and t.is_test)
        union all
        select pa.created_at, public.sheet_csv('P' || pa.id, to_char(pa.created_at at time zone z, d), '', '', '', '', pa.amount::text,
          to_char(coalesce(pa.reviewed_at, pa.created_at) at time zone z, d), 'ไม่มีข้อมูลการจอง', nullif(pa.refunded_amount, 0)::text,
          case when pa.refunded_amount > 0 then to_char(pa.refunded_at at time zone z, d) end)
        from public.payments pa where pa.request_id is null and pa.status = 'approved' and not pa.is_test
      ) a order by o desc limit 2000) b;
  elsif p_tab = 'complaints' then
    select string_agg(l, e'\n' order by o) into res from (
      select l, o from (
        select x.created_at o, public.sheet_csv('D' || x.id, to_char(x.created_at at time zone z, d), 'หลังจ่ายเงิน',
          case when x.refund_reason = 'room_taken' then 'ห้องไม่ว่างแล้ว' when x.refund_reason in ('not_as_listed', 'price_mismatch') or x.kind = 'wrong_info' then 'ข้อมูลไม่ตรงปก'
               when x.refund_reason = 'no_contact_owner' or x.kind = 'no_contact' then 'ติดต่อเจ้าของหอไม่ได้' when x.refund_reason = 'suspect_scam' or x.kind = 'scam' then 'สงสัยหลอกลวง'
               when x.kind = 'refund' then 'ขอคืนเงิน' else 'อื่นๆ' end,
          po.dorm_name, left(x.detail, 300), case x.status when 'open' then 'ใหม่' when 'investigating' then 'กำลังตรวจ' when 'refunded' then 'คืนเงินแล้ว' else 'ปิดเรื่อง' end,
          left(x.admin_note, 300), to_char(x.resolved_at at time zone z, d)) l
        from public.disputes x left join public.payments pa on pa.id = x.payment_id left join public.requests rq on rq.id = pa.request_id
        left join public.rooms ro on ro.id = rq.room_id left join public.posts po on po.id = ro.post_id
        where pa.is_test is not true
        union all
        select x.created_at, public.sheet_csv('P' || x.id, to_char(x.created_at at time zone z, d), 'รายงานประกาศ',
          case when x.reason in ('fake', 'scam') then 'สงสัยหลอกลวง' when x.reason = 'wrong_info' then 'ข้อมูลไม่ตรงปก' when x.reason = 'unavailable' then 'ห้องไม่ว่างแล้ว' when x.reason = 'spam' then 'สแปม' else 'อื่นๆ' end,
          po.dorm_name, left(x.detail, 300), case x.status when 'open' then 'ใหม่' else 'ปิดเรื่อง' end, left(x.admin_note, 300), to_char(x.reviewed_at at time zone z, d))
        from public.post_reports x left join public.posts po on po.id = x.post_id
        union all
        select x.created_at, public.sheet_csv('R' || x.id, to_char(x.created_at at time zone z, d), 'รายงานรีวิว', 'รีวิวไม่เหมาะสม', po.dorm_name, left(x.detail, 300),
          case x.status when 'open' then 'ใหม่' else 'ปิดเรื่อง' end, left(x.admin_note, 300), to_char(x.reviewed_at at time zone z, d))
        from public.review_reports x left join public.reviews rv on rv.id = x.review_id left join public.posts po on po.id = rv.post_id
      ) a order by o desc limit 2000) b;
  elsif p_tab = 'verifications' then
    select string_agg(l, e'\n' order by o) into res from (
      select x.submitted_at o, public.sheet_csv(x.id::text, to_char(x.submitted_at at time zone z, d),
        case x.kind when 'rent' then 'เจ้าของหอ/บ้านเช่า' when 'resale' then 'ขายต่อสัญญา' else 'พาร์ทเนอร์' end, '', '',
        case x.status when 'approved' then 'ผ่าน' when 'rejected' then 'ไม่ผ่าน' else 'รอตรวจ' end, to_char(x.reviewed_at at time zone z, d), '') l
      from public.verifications x order by 1 desc limit 2000) b;
  elsif p_tab = 'users' then
    select string_agg(public.sheet_csv(to_char(m, d), dv::text, mb::text), e'\n' order by m) into res from (
      select m, sum(dv) dv, sum(mb) mb from (
        select month m, devices dv, members mb from public.monthly_users
        union all select month, count(*) filter (where kind = 'device'), count(*) filter (where kind = 'member') from public.monthly_seen group by month) q group by m) w;
  end if;
  return coalesce(res, '');
end $f$;
