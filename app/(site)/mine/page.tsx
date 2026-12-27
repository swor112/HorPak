import Link from 'next/link';
import { requireMe } from '@/lib/supabase/server';
import { baht, must, pct, type Settings } from '@/lib/db';
import { SLIP_SELECT, canSendLate, myBookings, slipStates, type MyBooking, type SlipRow } from '@/lib/bookings';
import BookingPay from '@/components/site/BookingPay';
import ContactReveal from '@/components/site/ContactReveal';
import { getT } from '@/lib/i18n-server';
import { fixed, fmtTimeL } from '@/lib/i18n';
import { endedPaid, refundClosed, refundDeadline } from '@/lib/moderation';

export const dynamic = 'force-dynamic';

/**
 * การจองของฉัน: ชำระค่าจองที่ค้าง · ดูเบอร์เจ้าของและรหัสการจอง · ขอคืนเงิน
 * ต้องใช้ได้ครบในหน้านี้แม้ประกาศถูกปิดหรือซ่อนไปแล้ว (หน้าประกาศจะเปิดไม่ได้)
 */
export default async function MinePage() {
  const [{ sb, user }, { lang, t }] = await Promise.all([requireMe('/mine'), getT()]);
  const fmtTime = (x: string | number) => fmtTimeL(lang, x);
  const [rows, st, payRows] = await Promise.all([
    myBookings(sb),
    sb.from('app_settings').select('*').single(),
    sb.from('payments').select(SLIP_SELECT).eq('payer_id', user.id).order('id', { ascending: false }),
  ]);
  const s = must(st) as Settings;
  const slips = slipStates(must(payRows) as SlipRow[] | null);
  const hold = Number(s.reserve_hold_h) || 72;
  const active = rows.filter((r) => r.status === 'stpay').length;

  const pill = (r: MyBooking) => {
    const slip = slips.get(r.id);
    const ended = endedPaid(r.status, slip?.paid);
    return {
      wait: <span className="pill">{t('วิธีจองแบบเก่า ปิดแล้ว จองใหม่ได้', 'Old booking method closed. You can book again.')}</span>,
      stpay: <span className="pill lockp">{slip?.pending ? t('ล็อกห้องไว้ให้ · กำลังตรวจสลิปของคุณ', 'Room held for you · checking your slip')
        : <>{t('ล็อกห้องไว้ให้ ชำระค่าจองภายใน', 'Room held for you. Pay the booking fee by')} {r.student_deadline && fmtTime(r.student_deadline)}</>}</span>,
      open: <span className="pill resv">{t('ติดจอง · ชำระค่าจองแล้ว ติดต่อเจ้าของโพสต์ได้เลย', 'Reserved · fee paid, you can contact the poster now')}</span>,
      expired: ended === 'refunded'
        ? <span className="pill ok">{t(`คืนค่าจองแล้ว ${baht(slip!.paid!.amount)} บาท`, `฿${baht(slip!.paid!.amount)} booking fee refunded`)}</span>
        : <span className="pill">{r.discount_code || ended ? t('ห้องไม่ว่างแล้ว · กดขอคืนค่าจองเต็มจำนวนได้', 'Room no longer available · request your full refund')
          : slip?.pending ? t('หมดเวลาล็อกห้องแล้ว · กำลังตรวจสลิปของคุณ', 'Hold expired · checking your slip')
          : r.expire_reason === 'student' ? slip?.rejected ? t('สลิปไม่ผ่าน และหมดเวลาชำระแล้ว', 'Slip not accepted and the hold has expired') : t('ไม่ได้ชำระค่าจองทันเวลา', 'Booking fee not paid in time')
          : r.expire_reason === 'system' ? t('เว็บเปลี่ยนวิธีจอง จองใหม่ได้', 'Booking method changed. You can book again.') : t('ประกาศปิดแล้ว', 'Listing closed')}</span>,
      done: <span className="pill ok">{t('ได้ห้องแล้ว · การจองสำเร็จ', 'Got the room · booking completed')}</span>,
      cancelled: <span className="pill">{t('ยกเลิกแล้ว', 'Cancelled')} ({fixed(lang, r.cancel_reason)})</span>,
    }[r.status];
  };

  return (
    <div className="wrap form">
      <h1>{t('การจองของฉัน', 'My bookings')}</h1>
      <p className="note" style={{ marginBottom: 16 }}>
        {t(`ค่าจอง ${pct(s.booking_rate)}% ของเงินประกัน (ขายต่อ: มูลค่าสัญญา) ใช้ลดค่าห้องได้ · ห้องเต็ม ผิดพลาด หรือไม่พอใจ ขอคืนได้เต็มจำนวน (ไม่พอใจ ขอภายใน ${hold} ชม. หลังชำระ)`,
          `Booking fee is ${pct(s.booking_rate)}% of the deposit (resale: lease price) and is deducted from your rent · full refund if the room is taken, there is a mistake, or you are not satisfied (within ${hold} h of payment)`)}
        {' · '}{t(`จองค้างชำระได้พร้อมกัน ${s.max_active_requests} ห้อง ตอนนี้`, `Up to ${s.max_active_requests} unpaid bookings at a time, now`)} <b style={{ color: 'var(--ink)' }}>{active}</b>
      </p>
      <div className="box">
        {rows.length === 0 && <p className="note">{t('ยังไม่ได้จองห้องไหน', 'No bookings yet.')} <Link href="/">{t('ไปดูห้อง', 'Browse rooms')}</Link></p>}
        {rows.map((r) => {
          const hs = r.kind === 'house';
          const slip = slips.get(r.id);
          const paid = slip?.paid ?? null;
          const refundTo = refundDeadline(r.status, paid?.reviewed_at, hold);
          const closed = refundClosed(r.status, paid?.reviewed_at, hold);
          const pay = { requestId: r.id, uid: user.id, resale: r.kind === 'resale', house: hs, amount: r.student_fee ?? 0, holdH: hold, slip };
          return (
            <div className="ord" key={r.id} style={{ display: 'block' }}>
              <div><b>{r.dorm_name} {hs ? t('หลัง', 'house') : t('ห้อง', 'room')} {r.room_no}</b> · {r.is_air ? t('แอร์', 'Air-con') : t('พัดลม', 'Fan')}<br />
                <span className="note">{t('จองเมื่อ', 'Booked')} {fmtTime(r.created_at)}{r.move_month && <>, {t('ย้ายเข้า', 'move-in')} {r.move_month}</>}{r.student_fee ? t(` · ค่าจอง ${baht(r.student_fee)} บาท`, ` · booking fee ฿${baht(r.student_fee)}`) : ''}</span><br />{pill(r)}
                {r.discount_code && r.status === 'open' && <div className="note" style={{ marginTop: 4 }}>{t('รหัสการจอง', 'Booking code')} <b style={{ color: 'var(--ink)' }}>{r.discount_code}</b> {hs ? t(`แจ้งเจ้าของบ้านเพื่อลดค่าเช่า ${baht(r.student_fee)} บาท`, `show it to the house owner to get ฿${baht(r.student_fee)} off your rent`) : t(`แจ้งเจ้าของหอเพื่อลดค่าห้อง ${baht(r.student_fee)} บาท`, `show it to the dorm owner to get ฿${baht(r.student_fee)} off your rent`)}</div>}
              </div>
              {!r.post_visible && (
                <div className="note" style={{ marginTop: 4 }}>{['stpay', 'open', 'done'].includes(r.status)
                  ? t('หน้าประกาศนี้ปิดอยู่ แต่การจองของคุณยังอยู่ครบ ทำทุกอย่างได้จากหน้านี้', 'This listing page is closed, but your booking is still here. You can do everything from this page.')
                  : t('หน้าประกาศนี้ปิดอยู่', 'This listing page is closed.')}</div>
              )}
              {r.status === 'stpay' && r.student_deadline && <BookingPay {...pay} deadline={r.student_deadline} />}
              {/* โอนไปแล้วแต่หมดเวลา: ยังแนบสลิปได้ · ส่งแล้วแสดงผลตรวจแทน */}
              {r.status === 'expired' && slip?.pending && <BookingPay {...pay} late deadline={r.student_deadline ?? r.created_at} />}
              {!slip?.pending && canSendLate(r, slip, rows) && (
                <details className="late-slip" open={!!slip?.rejected}>
                  <summary>{t('โอนค่าจองไปแล้ว? แนบสลิปที่นี่', 'Already paid? Attach your slip here')}</summary>
                  <BookingPay {...pay} late deadline={r.student_deadline!} />
                </details>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'flex-start' }}>
                {r.status === 'open' && <ContactReveal requestId={r.id} who="owner" />}
                {r.post_visible && <Link className="btn sec" href={`/p/${r.post_id}?room=${r.room_id}`}>{hs ? t('ดูบ้าน', 'View house') : t('ดูห้อง', 'View room')}</Link>}
                {/* รีวิวติดตัวผู้ลงประกาศ ไปรีวิวที่หน้าโปรไฟล์ (ประกาศปิดไปแล้วก็ยังรีวิวได้) */}
                {r.discount_code && <Link className="btn sec" href={`/u/${r.owner_id}#reviews`}>★ {t(`รีวิว${r.poster_name}`, `Review ${r.poster_name}`)}</Link>}
                {paid && (closed || endedPaid(r.status, paid) === 'refunded'
                  ? <Link className="btn sec" href={`/support?pay=${paid.id}#refund`}>{t('แจ้งปัญหา', 'Report a problem')}</Link>
                  : <Link className="btn sec refund-b" href={`/support?pay=${paid.id}#refund`}>{t('ขอคืนเงิน / แจ้งปัญหา', 'Request refund / report a problem')}</Link>)}
              </div>
              {refundTo !== null && (
                <div className="note" style={{ marginTop: 4 }}>{closed
                  ? t(`เลยกำหนดขอคืนค่าจองแล้ว (ขอได้ภายใน ${hold} ชม. หลังชำระ)`, `The refund window has closed (${hold} h after payment)`)
                  : t(`ขอคืนค่าจองได้ถึง ${fmtTime(refundTo)}`, `You can request a refund until ${fmtTime(refundTo)}`)}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
