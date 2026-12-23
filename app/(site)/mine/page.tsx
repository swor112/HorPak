import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { baht, bookingFee, pct, type Post, type RequestRow, type Room, type Settings } from '@/lib/db';
import BookingPay from '@/components/site/BookingPay';
import { getT } from '@/lib/i18n-server';
import { fixed, fmtTimeL } from '@/lib/i18n';
import { endedPaid, refundClosed, refundDeadline, type PaidInfo } from '@/lib/moderation';

export const dynamic = 'force-dynamic';

type Row = RequestRow & { rooms: Room & { posts: Pick<Post, 'id' | 'kind' | 'dorm_name' | 'owner_id' | 'poster_name'> } };

/** การจองของฉัน: ชำระค่าจองที่ค้าง · ดูรหัสการจอง · ขอคืนเงิน */
export default async function MinePage() {
  const [{ sb, user }, { lang, t }] = await Promise.all([getMe(), getT()]);
  const fmtTime = (x: string) => fmtTimeL(lang, x);
  if (!user) redirect('/login?next=/mine');
  const [{ data }, { data: st }, { data: pays }] = await Promise.all([
    sb.from('requests').select('*,rooms(*,posts(id,kind,dorm_name,owner_id,poster_name))').eq('student_id', user.id).order('created_at', { ascending: false }),
    sb.from('app_settings').select('*').single(),
    sb.from('payments').select('id,request_id,status,reviewed_at,amount,refunded_amount').eq('payer_id', user.id).in('status', ['pending', 'approved']).order('id', { ascending: false }),
  ]);
  const s = st as Settings;
  const rows = (data ?? []) as unknown as Row[];
  const pendingReq = new Set((pays ?? []).filter((x) => x.status === 'pending').map((x) => x.request_id));
  // รายการชำระที่สำเร็จของแต่ละการจอง → ปุ่มขอคืนเงินเปิดฟอร์มพร้อมเลือกรายการนี้ไว้ให้
  const paidOf = new Map<number, number>();
  const paidAt = new Map<number, string>();
  const payOf = new Map<number, PaidInfo>();
  for (const x of pays ?? []) if (x.status === 'approved' && x.request_id && !paidOf.has(x.request_id)) { paidOf.set(x.request_id, x.id); payOf.set(x.request_id, x); if (x.reviewed_at) paidAt.set(x.request_id, x.reviewed_at); }
  const hold = Number(s.reserve_hold_h) || 72;
  const active = rows.filter((r) => r.status === 'stpay').length;

  const pill = (r: Row) => ({
    wait: <span className="pill">{t('วิธีจองแบบเก่า ปิดแล้ว จองใหม่ได้', 'Old booking method closed. You can book again.')}</span>,
    stpay: <span className="pill lockp">{t('ล็อกห้องไว้ให้ ชำระค่าจองภายใน', 'Room held for you. Pay the booking fee by')} {r.student_deadline && fmtTime(r.student_deadline)}</span>,
    open: <span className="pill resv">{t('ติดจอง · กด "ดูห้อง" เพื่อดูเบอร์และ LINE เจ้าของโพสต์', 'Reserved · tap "View room" for the poster\'s phone and LINE')}</span>,
    expired: endedPaid(r.status, payOf.get(r.id)) === 'refunded'
      ? <span className="pill ok">{t(`คืนค่าจองแล้ว ${baht(payOf.get(r.id)!.amount)} บาท`, `฿${baht(payOf.get(r.id)!.amount)} booking fee refunded`)}</span>
      : <span className="pill">{r.discount_code || endedPaid(r.status, payOf.get(r.id)) ? t('ห้องไม่ว่างแล้ว · กดขอคืนค่าจองเต็มจำนวนได้', 'Room no longer available · request your full refund') : r.expire_reason === 'student' ? t('ไม่ได้ชำระค่าจองทันเวลา', 'Booking fee not paid in time') : r.expire_reason === 'system' ? t('เว็บเปลี่ยนวิธีจอง จองใหม่ได้', 'Booking method changed. You can book again.') : t('ประกาศปิดแล้ว', 'Listing closed')}</span>,
    done: <span className="pill ok">{t('ได้ห้องแล้ว · การจองสำเร็จ', 'Got the room · booking completed')}</span>,
    cancelled: <span className="pill">{t('ยกเลิกแล้ว', 'Cancelled')} ({fixed(lang, r.cancel_reason)})</span>,
  })[r.status];

  return (
    <div className="wrap form">
      <h1>{t('การจองของฉัน', 'My bookings')}</h1>
      <p className="note" style={{ marginBottom: 16 }}>
        {t(`ค่าจอง ${pct(s.booking_rate)}% ของเงินประกัน (ขายต่อ: มูลค่าสัญญา) ใช้ลดค่าห้องได้ · ห้องเต็ม ผิดพลาด หรือไม่พอใจ ขอคืนได้เต็มจำนวน`,
          `Booking fee is ${pct(s.booking_rate)}% of the deposit (resale: lease price) and is deducted from your rent · full refund if the room is taken, there is a mistake, or you are not satisfied`)}
        {' · '}{t(`จองค้างชำระได้พร้อมกัน ${s.max_active_requests} ห้อง ตอนนี้`, `Up to ${s.max_active_requests} unpaid bookings at a time, now`)} <b style={{ color: 'var(--ink)' }}>{active}</b>
      </p>
      <div className="box">
        {rows.length === 0 && <p className="note">{t('ยังไม่ได้จองห้องไหน', 'No bookings yet.')} <Link href="/">{t('ไปดูห้อง', 'Browse rooms')}</Link></p>}
        {rows.map((r) => {
          const post = r.rooms.posts;
          const hs = post.kind === 'house';
          return (
            <div className="ord" key={r.id} style={{ display: 'block' }}>
              <div><b>{post.dorm_name} {hs ? t('หลัง', 'house') : t('ห้อง', 'room')} {r.rooms.room_no}</b> · {r.rooms.is_air ? t('แอร์', 'Air-con') : t('พัดลม', 'Fan')}<br />
                <span className="note">{t('จองเมื่อ', 'Booked')} {fmtTime(r.created_at)}{r.move_month && <>, {t('ย้ายเข้า', 'move-in')} {r.move_month}</>}{r.student_fee ? t(` · ค่าจอง ${baht(r.student_fee)} บาท`, ` · booking fee ฿${baht(r.student_fee)}`) : ''}</span><br />{pill(r)}
                {r.discount_code && r.status === 'open' && <div className="note" style={{ marginTop: 4 }}>{t('รหัสการจอง', 'Booking code')} <b style={{ color: 'var(--ink)' }}>{r.discount_code}</b> {hs ? t(`แจ้งเจ้าของบ้านเพื่อลดค่าเช่า ${baht(r.student_fee)} บาท`, `show it to the house owner to get ฿${baht(r.student_fee)} off your rent`) : t(`แจ้งเจ้าของหอเพื่อลดค่าห้อง ${baht(r.student_fee)} บาท`, `show it to the dorm owner to get ฿${baht(r.student_fee)} off your rent`)}</div>}
              </div>
              {r.status === 'stpay' && r.student_deadline && (
                <BookingPay requestId={r.id} uid={user.id} deadline={r.student_deadline} resale={post.kind === 'resale'} house={hs}
                  amount={r.student_fee ?? bookingFee(s, post, r.rooms)} pending={pendingReq.has(r.id)} holdH={hold} />
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <Link className={r.status === 'open' ? 'btn' : 'btn sec'} href={`/p/${post.id}?room=${r.room_id}`}>{r.status === 'open' ? t('ดูเบอร์และ LINE เจ้าของโพสต์', 'Poster phone & LINE') : hs ? t('ดูบ้าน', 'View house') : t('ดูห้อง', 'View room')}</Link>
                {/* รีวิวติดตัวผู้ลงประกาศ ไปรีวิวที่หน้าโปรไฟล์ (ประกาศปิดไปแล้วก็ยังรีวิวได้) */}
                {r.discount_code && <Link className="btn sec" href={`/u/${post.owner_id}#reviews`}>★ {t(`รีวิว${post.poster_name}`, `Review ${post.poster_name}`)}</Link>}
                {paidOf.has(r.id) && (refundClosed(r.status, paidAt.get(r.id), hold) || endedPaid(r.status, payOf.get(r.id)) === 'refunded'
                  ? <Link className="btn sec" href={`/support?pay=${paidOf.get(r.id)}#refund`}>{t('แจ้งปัญหา', 'Report a problem')}</Link>
                  : <Link className="btn sec refund-b" href={`/support?pay=${paidOf.get(r.id)}#refund`}>{t('ขอคืนเงิน / แจ้งปัญหา', 'Request refund / report a problem')}</Link>)}
              </div>
              {paidOf.has(r.id) && refundDeadline(r.status, paidAt.get(r.id), hold) !== null && (
                <div className="note" style={{ marginTop: 4 }}>{refundClosed(r.status, paidAt.get(r.id), hold)
                  ? t(`เลยกำหนดขอคืนค่าจองแล้ว (ขอได้ภายใน ${hold} ชม. หลังชำระ)`, `The refund window has closed (${hold} h after payment)`)
                  : t(`ขอคืนค่าจองได้ถึง ${fmtTime(new Date(refundDeadline(r.status, paidAt.get(r.id), hold)!).toISOString())}`, `You can request a refund until ${fmtTime(new Date(refundDeadline(r.status, paidAt.get(r.id), hold)!).toISOString())}`)}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
