import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { baht, bookingFee, pct, type Post, type RequestRow, type Room, type Settings } from '@/lib/db';
import BookingPay from '@/components/site/BookingPay';
import { getT } from '@/lib/i18n-server';
import { fixed, fmtTimeL } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

// rooms/posts เป็น null ได้เมื่อประกาศถูกปิด/ซ่อน/ลบ (RLS ไม่ให้ผู้จองเห็นแล้ว)
type Row = RequestRow & { rooms: (Room & { posts: Pick<Post, 'id' | 'kind' | 'dorm_name'> | null }) | null };

/** การจองของฉัน: ชำระค่าจองที่ค้าง · ดูรหัสการจอง · ขอคืนเงิน */
export default async function MinePage() {
  const [{ sb, user }, { lang, t }] = await Promise.all([getMe(), getT()]);
  const fmtTime = (x: string) => fmtTimeL(lang, x);
  if (!user) redirect('/login?next=/mine');
  const [{ data }, { data: st }, { data: pays }] = await Promise.all([
    sb.from('requests').select('*,rooms(*,posts(id,kind,dorm_name))').eq('student_id', user.id).order('created_at', { ascending: false }),
    sb.from('app_settings').select('*').single(),
    sb.from('payments').select('id,request_id,status').eq('payer_id', user.id).in('status', ['pending', 'approved']).order('id', { ascending: false }),
  ]);
  const s = st as Settings;
  const rows = (data ?? []) as unknown as Row[];
  const pendingReq = new Set((pays ?? []).filter((x) => x.status === 'pending').map((x) => x.request_id));
  // รายการชำระที่สำเร็จของแต่ละการจอง → ปุ่มขอคืนเงินเปิดฟอร์มพร้อมเลือกรายการนี้ไว้ให้
  const paidOf = new Map<number, number>();
  for (const x of pays ?? []) if (x.status === 'approved' && x.request_id && !paidOf.has(x.request_id)) paidOf.set(x.request_id, x.id);
  const active = rows.filter((r) => r.status === 'stpay').length;

  // gone = ประกาศปิด/ลบแล้ว: ไม่มีปุ่มติดต่อและแนบสลิปไม่ได้ ป้ายจึงห้ามบอกให้กดปุ่ม/ชำระ
  const pill = (r: Row, gone = false) => (gone && r.status === 'stpay' ? <span className="pill">{t('ประกาศปิดแล้ว ไม่ต้องชำระค่าจอง', 'Listing closed. No need to pay the booking fee.')}</span>
    : gone && r.status === 'open' ? <span className="pill resv">{t('ติดจอง (ชำระค่าจองแล้ว)', 'Reserved (booking fee paid)')}</span> : {
    wait: <span className="pill">{t('วิธีจองแบบเก่า ปิดแล้ว จองใหม่ได้', 'Old booking method closed. You can book again.')}</span>,
    stpay: <span className="pill lockp">{t('ล็อกห้องไว้ให้ ชำระค่าจองภายใน', 'Room held for you. Pay the booking fee by')} {r.student_deadline && fmtTime(r.student_deadline)}</span>,
    open: <span className="pill resv">{t('ติดจอง · กด "ดูเบอร์และ LINE เจ้าของโพสต์" เพื่อติดต่อ', 'Reserved · tap "Poster phone & LINE" to get in touch')}</span>,
    expired: <span className="pill">{r.discount_code ? t('ห้องไม่ว่างแล้ว · คืนค่าจองเต็มจำนวน', 'Room no longer available · full refund') : r.expire_reason === 'student' ? t('ไม่ได้ชำระค่าจองทันเวลา', 'Booking fee not paid in time') : r.expire_reason === 'system' ? t('เว็บเปลี่ยนวิธีจอง จองใหม่ได้', 'Booking method changed. You can book again.') : t('ประกาศปิดแล้ว', 'Listing closed')}</span>,
    cancelled: <span className="pill">{t('ยกเลิกแล้ว', 'Cancelled')} ({fixed(lang, r.cancel_reason)})</span>,
  }[r.status]);

  return (
    <div className="wrap form">
      <h1>{t('การจองของฉัน', 'My bookings')}</h1>
      <p className="note" style={{ marginBottom: 16 }}>
        {t(`ค่าจอง ${pct(s.booking_rate)}% ของเงินประกัน (ห้องที่ไม่มีเงินประกันคิดจากค่าห้อง/เดือน · บ้านเช่า: เงินประกันบ้าน · ขายต่อ: ราคาขายต่อสัญญา) ใช้ลดค่าห้องได้ · ห้องเต็ม ผิดพลาด หรือไม่พอใจ ขอคืนได้เต็มจำนวน`,
          `Booking fee is ${pct(s.booking_rate)}% of the deposit (rooms with no deposit use the monthly rent · houses: house deposit · resale: resale price) and is deducted from your rent · full refund if the room is taken, there is a mistake, or you are not satisfied`)}
        {' · '}{t(`จองค้างชำระได้พร้อมกัน ${s.max_active_requests} ห้อง ตอนนี้`, `Up to ${s.max_active_requests} unpaid bookings at a time, now`)} <b style={{ color: 'var(--ink)' }}>{active}</b>
      </p>
      <div className="box">
        {rows.length === 0 && <p className="note">{t('ยังไม่ได้จองห้องไหน', 'No bookings yet.')} <Link href="/">{t('ไปดูห้อง', 'Browse rooms')}</Link></p>}
        {rows.map((r) => {
          const post = r.rooms?.posts;
          // ประกาศปิด/ซ่อน/ลบแล้ว: ไม่มีลิงก์ไปโพสต์ แต่ยังขอคืนเงินได้ถ้าเคยชำระ
          if (!r.rooms || !post) return (
            <div className="ord" key={r.id} style={{ display: 'block' }}>
              <div><b>{t('ประกาศนี้ปิดหรือถูกลบแล้ว', 'This listing is closed or removed')}</b><br />
                <span className="note">{t('จองเมื่อ', 'Booked')} {fmtTime(r.created_at)}{r.student_fee ? t(` · ค่าจอง ${baht(r.student_fee)} บาท`, ` · booking fee ฿${baht(r.student_fee)}`) : ''}</span><br />{pill(r, true)}
                {r.status === 'stpay' && <div className="note" style={{ marginTop: 4 }}>{t('ถ้าโอนค่าจองไปแล้ว', 'Already paid?')} <Link href="/support">{t('แจ้งทีมงาน', 'Tell our team')}</Link></div>}</div>
              {paidOf.has(r.id) && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}><Link className="btn sec refund-b" href={`/support?pay=${paidOf.get(r.id)}#refund`}>{t('ขอคืนเงิน / แจ้งปัญหา', 'Request refund / report a problem')}</Link></div>}
            </div>
          );
          const room = r.rooms;
          const hs = post.kind === 'house';
          return (
            <div className="ord" key={r.id} style={{ display: 'block' }}>
              <div><b>{post.dorm_name} {hs ? t('หลัง', 'house') : t('ห้อง', 'room')} {room.room_no}</b> · {room.is_air ? t('แอร์', 'Air-con') : t('พัดลม', 'Fan')}<br />
                <span className="note">{t('จองเมื่อ', 'Booked')} {fmtTime(r.created_at)}{r.move_month && <>, {t('ย้ายเข้า', 'move-in')} {r.move_month}</>}{r.student_fee ? t(` · ค่าจอง ${baht(r.student_fee)} บาท`, ` · booking fee ฿${baht(r.student_fee)}`) : ''}</span><br />{pill(r)}
                {r.discount_code && r.status === 'open' && <div className="note" style={{ marginTop: 4 }}>{t('รหัสการจอง', 'Booking code')} <b style={{ color: 'var(--ink)' }}>{r.discount_code}</b> {hs ? t(`แจ้งเจ้าของบ้านเพื่อลดค่าเช่า ${baht(r.student_fee)} บาท`, `show it to the house owner to get ฿${baht(r.student_fee)} off your rent`) : t(`แจ้งเจ้าของหอเพื่อลดค่าห้อง ${baht(r.student_fee)} บาท`, `show it to the dorm owner to get ฿${baht(r.student_fee)} off your rent`)}</div>}
              </div>
              {r.status === 'stpay' && r.student_deadline && (
                <BookingPay requestId={r.id} uid={user.id} deadline={r.student_deadline} resale={post.kind === 'resale'} house={hs}
                  amount={r.student_fee ?? bookingFee(s, post, room)} pending={pendingReq.has(r.id)} ratePct={pct(s.booking_rate)} deposit={room.deposit} />
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {r.status === 'open' && <Link className="btn" href={`/p/${post.id}?room=${r.room_id}#book`}>{t('ดูเบอร์และ LINE เจ้าของโพสต์', 'Poster phone & LINE')}</Link>}
                <Link className="btn sec" href={`/p/${post.id}?room=${r.room_id}`}>{t('ดูโพสต์', 'View post')}</Link>
                {r.discount_code && <Link className="btn sec" href={`/p/${post.id}?room=${r.room_id}#reviews`}>★ {hs ? t('รีวิวบ้านนี้', 'Review this house') : t('รีวิวหอนี้', 'Review this dorm')}</Link>}
                {paidOf.has(r.id) && <Link className="btn sec refund-b" href={`/support?pay=${paidOf.get(r.id)}#refund`}>{t('ขอคืนเงิน / แจ้งปัญหา', 'Request refund / report a problem')}</Link>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
