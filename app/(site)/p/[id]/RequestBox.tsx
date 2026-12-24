'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshListings } from '@/lib/refresh-cache';
import { CANCEL_REASONS } from '@/lib/config';
import { baht, errText, type RequestRow, type RoomStatus } from '@/lib/db';
import type { SlipState } from '@/lib/bookings';
import BookingPay, { BookingTerms, RefundWindowNotice } from '@/components/site/BookingPay';
import { useT } from '@/components/site/LangProvider';
import { fixed, type T } from '@/lib/i18n';

type Props = {
  loggedIn: boolean; isOwner: boolean; banned: boolean; postId: number; roomId: number; roomNo: string; resale: boolean; house?: boolean;
  roomAvailable: boolean; locked: boolean; roomStatus: RoomStatus; holdH: number; myReq: RequestRow | null; activeCount: number; maxReq: number;
  fee: number; ratePct: number; payMin: number; uid: string | null;
  /** สลิปของการจองนี้ (myReq) */
  slip: SlipState | null;
  /** การจองก่อนหน้าสิ้นสุดแล้วแต่เคยโอนเงิน: ต้องขอคืน / คืนแล้ว */
  ended?: 'claim' | 'refunded' | null;
  others: { id: number; label: string; price: number }[]; againAt: string | null;
};

const left = (t: T, ms: number) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} ${t('ชม.', 'h')}${m % 60 ? ` ${m % 60} ${t('นาที', 'min')}` : ''}` : `${m} ${t('นาที', 'min')}`;
};

/** นับถอยหลังเวลาที่จองห้องเดิมซ้ำได้ (อัปเดตทุก 30 วินาที) */
function useCountdown(until: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [until]);
  const ms = until ? +new Date(until) - now : 0;
  return ms > 0 ? ms : 0;
}

/**
 * กล่องจองห้อง: กดจอง → แจ้งยอดค่าจอง 3% + ข้อความกำกับ → ดำเนินการต่อ (ล็อกห้อง)
 * → หน้า QR ยอดที่ล็อกไว้ → แนบสลิป (ตรวจด้วย SlipOK) → ห้องขึ้น "ติดจอง" + เห็นเบอร์/LINE ของเจ้าของโพสต์
 */
export default function RequestBox(p: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ nick: '', phone: '', line: '', ok: false, ack: false });
  const [cancelReason, setCancelReason] = useState('');
  const [contact, setContact] = useState<{ name: string; phone: string; line_id: string; discount_code: string } | null>(null);
  const [contactErr, setContactErr] = useState('');
  const [contactTry, setContactTry] = useState(0);
  const waitMs = useCountdown(p.againAt);
  const what = p.resale ? t('สัญญา', 'lease') : p.house ? t('บ้าน', 'house') : t('ห้อง', 'room');
  const priceWord = p.resale ? t('ค่าสัญญา', 'lease price') : p.house ? t('ค่าเช่า', 'rent') : t('ค่าห้อง', 'rent');
  // ข้อความที่พูดถึง "ห้อง" ตรงๆ: บ้านเช่าใช้คำของบ้านแทน
  const hx = (th: string, en: string, hth: string, hen: string) => (p.house ? t(hth, hen) : t(th, en));
  const thisOne = p.resale ? t('สัญญานี้', 'this lease') : p.house ? t(`หลัง ${p.roomNo}`, `house ${p.roomNo}`) : t(`ห้อง ${p.roomNo}`, `room ${p.roomNo}`);

  // เปิดหน้าแจ้งยอด: ใส่ชื่อ/เบอร์/LINE ที่กรอกตอนสมัครให้ก่อน (แก้ได้ · อ่านไม่ได้ก็พิมพ์เองได้)
  useEffect(() => {
    if (!open || !p.uid) return;
    sb.from('profiles').select('nickname,phone,line_id').eq('id', p.uid).maybeSingle().then(({ data }) => {
      if (data) setF((v) => ({ ...v, nick: v.nick || (data.nickname ?? '').slice(0, 40), phone: v.phone || (data.phone ?? ''), line: v.line || (data.line_id ?? '') }));
    });
  }, [open, p.uid, sb]);

  // เบอร์/LINE เจ้าของ: เฉพาะการจองที่ชำระแล้วและยังติดจอง (ฐานข้อมูลให้ดูแค่ช่วงนั้น)
  const paidReq = p.myReq?.status === 'open' ? p.myReq.id : null;
  useEffect(() => {
    if (!paidReq) return;
    let on = true;
    sb.rpc('get_request_contact', { p_id: paidReq }).then(({ data, error }) => {
      if (!on) return;
      const row = (data as NonNullable<typeof contact>[] | null)?.[0];
      if (row) { setContact(row); setContactErr(''); } else setContactErr(errText(error, lang));
    });
    return () => { on = false; };
  }, [sb, paidReq, contactTry, lang]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  const othersList = p.others.length > 0 && (
    <div className="sug"><div className="note" style={{ margin: 0 }}>{p.house ? t('หลังอื่นในประกาศนี้ที่ยังว่าง', 'Other free houses in this listing') : t('ห้องอื่นในหอนี้ที่ยังว่าง', 'Other free rooms in this dorm')}</div>
      {p.others.map((o) => <Link key={o.id} href={`/p/${p.postId}?room=${o.id}`}><span>{o.label}</span><b>{baht(o.price)} {t('บ.', '฿')}</b></Link>)}</div>
  );
  const booked = p.roomStatus !== 'available';
  const takenLabel = p.roomStatus === 'rented' ? t(`${what}นี้เต็มแล้ว`, `This ${what} is taken`) : p.roomStatus === 'reserved' ? t(`${what}นี้ติดจองแล้ว`, `This ${what} is reserved`) : t(`${what}นี้ไม่ว่างแล้ว`, `This ${what} is no longer available`);
  const lockedNote = <div className="alert lock-a"><b>{hx('มีผู้สนใจกำลังจองห้องนี้', 'Someone is booking this room', 'มีผู้สนใจกำลังจองบ้านหลังนี้', 'Someone is booking this house')}</b><br />{hx('ถ้าไม่ได้ชำระค่าจอง ห้องจะกลับมาให้จองได้อีกครั้ง', 'If they do not pay the booking fee, it becomes available again.', 'ถ้าไม่ได้ชำระค่าจอง บ้านจะกลับมาให้จองได้อีกครั้ง', 'If they do not pay the booking fee, it becomes available again.')}</div>;

  if (p.isOwner) return <div className="alert">{t('ประกาศนี้เป็นของคุณ', 'This is your listing')} <Link href="/seller">{t('จัดการประกาศ', 'Manage listings')}</Link></div>;
  if (!p.loggedIn) {
    if (!p.roomAvailable || booked) return <><button className="btn" disabled style={{ width: '100%' }}>{takenLabel}</button>{othersList}</>;
    if (p.locked) return <>{lockedNote}{othersList}</>;
    return <>
      <Link className="btn" style={{ width: '100%', display: 'flex', justifyContent: 'center' }} href={`/login?next=/p/${p.postId}?room=${p.roomId}`}>{t(`เข้าสู่ระบบเพื่อจอง${what}`, `Log in to book this ${what}`)}</Link>
      <p className="note">{t(`ค่าจอง ${p.ratePct}%${p.resale ? ' ของมูลค่าสัญญา' : ' ของเงินประกัน'} = ${baht(p.fee)} บาท ใช้ลด${priceWord}ได้ ${p.house ? 'บ้านมีผู้เช่าแล้ว' : 'ห้องเต็ม'}คืนเงินเต็มจำนวน`, `Booking fee ${p.ratePct}%${p.resale ? ' of the lease price' : ' of the deposit'} = ฿${baht(p.fee)}, deducted from the ${priceWord}. Full refund if the ${p.house ? 'house' : 'room'} is taken.`)}</p>
    </>;
  }

  const r = p.myReq;
  const paidId = p.slip?.paid?.id;
  if (r?.status === 'open') return (
    <>
      <div className="lock open">
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{t(`คุณจอง${thisOne}แล้ว · ติดจอง`, `You booked ${thisOne} · reserved`)}</div>
        <div className="note" style={{ margin: '0 0 6px' }}>{t('ติดต่อเจ้าของโพสต์ได้เลย', 'You can contact the poster now')}</div>
        {contact ? <>
          <div className="row"><span>{t('ผู้ลงประกาศ', 'Poster')}</span><span>{contact.name}</span></div>
          <div className="row"><span>{t('โทรศัพท์', 'Phone')}</span><span><a href={`tel:${contact.phone}`}>{contact.phone}</a></span></div>
          <div className="row"><span>LINE</span><span>{contact.line_id}</span></div>
        </> : contactErr ? <div className="err">{contactErr} <button type="button" className="linkbtn" onClick={() => { setContactErr(''); setContactTry((n) => n + 1); }}>{t('ลองใหม่', 'Try again')}</button></div>
          : <p className="note">{t('กำลังโหลด...', 'Loading...')}</p>}
        <div className="row" style={{ marginTop: 6 }}><span>{t('ค่าจองที่ชำระแล้ว', 'Booking fee paid')}</span><span>{t(`${baht(r.student_fee)} บาท`, `฿${baht(r.student_fee)}`)}</span></div>
        <div className="perk" style={{ marginTop: 8 }}><div style={{ fontWeight: 600 }}>{t('รหัสการจอง', 'Booking code')}</div><code>{contact?.discount_code ?? r.discount_code}</code>
          <div className="note" style={{ margin: '4px 0 0' }}>{t(`แจ้งรหัสนี้กับเจ้าของ${p.house ? 'บ้าน' : 'หอ'} ค่าจอง ${baht(r.student_fee)} บาทใช้ลด${priceWord}ได้`, `Show this code to the ${p.house ? 'house' : 'dorm'} owner: the ฿${baht(r.student_fee)} booking fee comes off the ${priceWord}`)}</div></div>
        {contact && <div className="alert" style={{ marginTop: 8 }}>{t(`ตอนโอน${priceWord} ชื่อบัญชีปลายทางต้องเป็น`, `When you pay the ${priceWord}, the receiving account name must be`)} <b>{contact.name}</b> {t('ถ้าไม่ตรงอย่าเพิ่งโอน แล้ว', 'If it differs, do not transfer and')}<Link href="/support">{t('แจ้งทีมงาน', 'tell our team')}</Link></div>}
        <p className="note">{hx('ห้องเต็ม เกิดข้อผิดพลาด หรือไม่พอใจ ขอคืนเงินเต็มจำนวนได้', 'Room taken, a mistake, or not satisfied? You can get a full refund', 'บ้านมีผู้เช่าแล้ว เกิดข้อผิดพลาด หรือไม่พอใจ ขอคืนเงินเต็มจำนวนได้', 'House taken, a mistake, or not satisfied? You can get a full refund')} {hx(`ภายใน ${p.holdH} ชม. หลังชำระ เลยกำหนดขอคืนไม่ได้ ระบบถือว่าตกลงเข้าพักและขึ้นห้องเต็ม`, `within ${p.holdH} h. Otherwise we treat it as a confirmed move-in and mark the room taken.`, `ภายใน ${p.holdH} ชม. หลังชำระ เลยกำหนดขอคืนไม่ได้ ระบบถือว่าตกลงเช่าและขึ้นสถานะเต็ม`, `within ${p.holdH} h. Otherwise we treat it as a confirmed move-in and mark the house taken.`)}</p>
        <Link className="btn sec refund-b" style={{ width: '100%', display: 'flex', justifyContent: 'center' }} href={paidId ? `/support?pay=${paidId}#refund` : '/support#refund'}>{t('ขอคืนเงิน / แจ้งปัญหา', 'Request refund / report a problem')}</Link>
      </div>
      {othersList}
    </>
  );
  if (r?.status === 'expired' && r.discount_code) return (
    <>
      <div className="alert"><b>{hx('การจองนี้ถูกยกเลิก เพราะห้องไม่ว่างแล้ว', 'This booking was cancelled because the room is no longer available', 'การจองนี้ถูกยกเลิก เพราะบ้านไม่ว่างแล้ว', 'This booking was cancelled because the house is no longer available')}</b><br />{t(`กดขอคืนค่าจอง ${baht(r.student_fee)} บาทเต็มจำนวนได้เลย (เลือกเหตุผล "ห้องเต็ม/ไม่ว่างแล้ว")`, `Request your full ฿${baht(r.student_fee)} refund (choose the reason "room taken").`)}</div>
      <Link className="btn sec refund-b" style={{ width: '100%', display: 'flex', justifyContent: 'center', marginTop: 8 }} href={paidId ? `/support?pay=${paidId}#refund` : '/support#refund'}>{t('ขอคืนเงิน', 'Request refund')}</Link>
      {othersList}
    </>
  );

  const pay = r && { requestId: r.id, amount: r.student_fee ?? p.fee, uid: p.uid!, resale: p.resale, house: p.house, slip: p.slip, holdH: p.holdH };
  if (r?.status === 'stpay') return (
    <div>
      <BookingPay {...pay!} deadline={r.student_deadline!} />
      {!p.slip?.pending && (
        <div style={{ marginTop: 10 }}>
          <label htmlFor="cr">{t('ไม่จองแล้ว? เลือกเหตุผลเพื่อยกเลิก (ยังไม่ได้โอน)', 'Changed your mind? Pick a reason to cancel (before paying)')}</label>
          <select id="cr" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}>
            <option value="">{t('เลือกเหตุผล', 'Choose a reason')}</option>{CANCEL_REASONS.map((x) => <option key={x} value={x}>{fixed(lang, x)}</option>)}
          </select>
          <button className="btn sec" disabled={!cancelReason || busy} style={{ width: '100%', marginTop: 8 }}
            onClick={async () => {
              setBusy(true); setErr('');
              const { error } = await sb.rpc('cancel_request', { p_id: r.id, p_reason: cancelReason });
              setBusy(false);
              if (error) setErr(errText(error, lang)); else void refreshListings().catch(() => {}).finally(() => router.refresh());
            }}>{t('ยกเลิกการจอง', 'Cancel booking')}</button>
          {err && <div className="err">{err}</div>}
        </div>
      )}
    </div>
  );

  // โอนช้า ส่งสลิปแล้วรอผลตรวจ: ไม่ให้จองซ้ำ (สลิปผ่านและห้องยังว่าง ระบบจองให้เอง)
  if (r?.status === 'expired' && p.slip?.pending) return <><BookingPay {...pay!} late deadline={r.student_deadline ?? r.created_at} />{othersList}</>;

  const expiredNote = r?.status === 'expired' && (p.ended === 'claim' ? (
    <div className="alert red"><b>{hx('ได้รับค่าจองแล้ว แต่ห้องนี้ไม่ว่างแล้ว', 'We received your fee, but this room is no longer available', 'ได้รับค่าจองแล้ว แต่บ้านหลังนี้ไม่ว่างแล้ว', 'We received your fee, but this house is no longer available')}</b><br />
      <Link href={`/support?pay=${paidId}#refund`}>{t('กดขอคืนเงินเต็มจำนวน', 'Request a full refund')}</Link></div>
  ) : p.ended === 'refunded' ? <div className="alert ok">{t('การจองก่อนหน้าสิ้นสุดแล้ว และคืนค่าจองให้แล้ว', 'Your previous booking ended and the fee was refunded.')}</div> : (
    <div className="alert">{r.expire_reason === 'student' ? <>{t('การจองก่อนหน้าหมดเวลาเพราะยังไม่ได้ชำระค่าจอง จองใหม่ได้', 'Your previous booking expired because the fee was not paid. You can book again.')}<br />{t('โอนเงินไปแล้ว?', 'Already paid?')} <Link href="/mine">{t('แนบสลิปที่หน้าการจองของฉัน', 'Attach your slip on My bookings')}</Link></> : r.expire_reason === 'system' ? t('เว็บเปลี่ยนวิธีจองแล้ว กดจองใหม่ได้เลย', 'The booking method changed. You can book again.') : t('การจองก่อนหน้าสิ้นสุดแล้ว', 'Your previous booking has ended.')}</div>
  ));
  if (!p.roomAvailable || booked) return <>{expiredNote}<button className="btn" disabled style={{ width: '100%' }}>{takenLabel}</button>{othersList}</>;
  if (p.locked) return <>{expiredNote}{lockedNote}{othersList}</>;
  if (p.banned) return <>{expiredNote}<div className="alert red">{t('บัญชีถูกระงับ จองไม่ได้', 'Account suspended, booking unavailable.')} <Link href="/support">{t('คุยกับทีมงาน', 'Talk to our team')}</Link></div></>;

  const full = p.activeCount >= p.maxReq;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });
  const book = async () => {
    if (!f.nick.trim() || !f.phone.trim() || !f.line.trim() || !f.ok) return setErr(t('กรอกชื่อเล่น เบอร์โทร LINE ID แล้วติ๊กช่องยินยอมก่อน', 'Fill in nickname, phone and LINE ID, then tick the consent box.'));
    if (!f.ack) return setErr(t(`ติ๊กรับทราบระยะเวลาการจอง ${p.holdH} ชม. ก่อน`, `Please confirm you understand the ${p.holdH}-hour booking period`));
    setErr(''); setBusy(true);
    const { error } = await sb.rpc('create_request', { p_room_id: p.roomId, p_nickname: f.nick, p_phone: f.phone, p_line: f.line, p_move: null, p_budget: null });
    setBusy(false);
    if (error) return setErr(errText(error, lang));
    setOpen(false);
    void refreshListings().catch(() => {}).finally(() => router.refresh()); // กลับมาเป็นสถานะรอชำระ → แสดงหน้า QR
  };

  return (
    <>
      {expiredNote}
      {waitMs > 0 ? <>
        <button className="btn" style={{ width: '100%' }} disabled>{hx('จองห้องนี้ซ้ำได้อีกใน', 'You can book this room again in', 'จองบ้านหลังนี้ซ้ำได้อีกใน', 'You can book this house again in')} {left(t, waitMs)}</button>
        <p className="note">{hx('คุณเพิ่งจองห้องนี้ไป เพื่อให้คนอื่นมีโอกาสจองด้วย ห้องเดิมจองซ้ำได้เมื่อครบเวลา ระหว่างนี้จองห้องอื่นได้ตามปกติ', 'You booked this room recently. To give others a chance, you can rebook it after the wait. You can book other rooms meanwhile.', 'คุณเพิ่งจองบ้านหลังนี้ไป เพื่อให้คนอื่นมีโอกาสจองด้วย หลังเดิมจองซ้ำได้เมื่อครบเวลา ระหว่างนี้จองหลังอื่นได้ตามปกติ', 'You booked this house recently. To give others a chance, you can rebook it after the wait. You can book other houses meanwhile.')}</p>
        {othersList}
      </> : <>
        <button className="btn" style={{ width: '100%' }} disabled={full} onClick={() => { setErr(''); setOpen(true); }}>
          {full ? t(`จองค้างชำระครบ ${p.maxReq} ${p.house ? 'รายการ' : 'ห้อง'}แล้ว`, `You already have ${p.maxReq} unpaid bookings`) : t(`จอง${thisOne}`, `Book ${thisOne}`)}
        </button>
        <p className="note">{t('ค่าจอง', 'Booking fee')} {p.ratePct}%{p.resale ? t(' ของมูลค่าสัญญา', ' of the lease price') : t(' ของเงินประกัน', ' of the deposit')} = <b style={{ color: 'var(--ink)' }}>{t(`${baht(p.fee)} บาท`, `฿${baht(p.fee)}`)}</b> {t(`ใช้ลด${priceWord}ได้ · ${p.house ? 'บ้านมีผู้เช่าแล้ว' : 'ห้องเต็ม'}คืนเงินเต็มจำนวน`, `deducted from the ${priceWord} · full refund if the ${p.house ? 'house' : 'room'} is taken`)}</p>
      </>}

      <div className={`modal${open ? ' on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="bkT" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
        {open && <div className="mbox">
          <h3 id="bkT" style={{ margin: '0 0 4px' }}>{t(`ชำระ ${p.ratePct}% เพื่อจอง${thisOne}`, `Pay ${p.ratePct}% to book ${thisOne}`)}</h3>
          <div className="amt">{t(`${baht(p.fee)} บาท`, `฿${baht(p.fee)}`)}</div>
          <p className="note" style={{ textAlign: 'center', marginTop: 0 }}>{p.ratePct}% {p.resale ? t('ของมูลค่าสัญญา', 'of the lease price') : t('ของเงินประกัน', 'of the deposit')} · {t('ยอดนี้ล็อกไว้แล้ว', 'amount locked')}</p>
          <BookingTerms amount={p.fee} resale={p.resale} house={p.house} />
          <RefundWindowNotice holdH={p.holdH} house={p.house} />
          <p className="note">{t(`กดดำเนินการต่อแล้ว ระบบล็อก${p.house ? 'บ้าน' : 'ห้อง'}ไว้ให้ ${p.payMin} นาที เพื่อสแกน QR ชำระ`, `After you continue, the ${p.house ? 'house' : 'room'} is held for ${p.payMin} minutes while you scan the QR to pay.`)}</p>

          <div style={{ borderTop: '1px dashed var(--line)', margin: '12px 0', paddingTop: 12 }}>
            <div className="note" style={{ margin: '0 0 8px' }}>{t('ข้อมูลของคุณ (เจ้าของโพสต์และทีมงานเห็นหลังชำระค่าจอง)', 'Your details (visible to the poster and our team after you pay)')}</div>
            <label htmlFor="mNick">{t('ชื่อเล่น', 'Nickname')} <em>*</em></label><input id="mNick" maxLength={40} value={f.nick} onChange={set('nick')} />
            <div className="grid2" style={{ margin: '10px 0' }}>
              <div><label htmlFor="mPhone">{t('เบอร์โทร', 'Phone')} <em>*</em></label><input id="mPhone" type="tel" inputMode="tel" maxLength={20} value={f.phone} onChange={set('phone')} /></div>
              <div><label htmlFor="mLine">LINE ID <em>*</em></label><input id="mLine" maxLength={50} value={f.line} onChange={set('line')} /></div>
            </div>
            <label className="chk"><input type="checkbox" checked={f.ok} onChange={set('ok')} /> {t('ยินยอมให้เจ้าของโพสต์และทีมงานเห็นชื่อเล่น เบอร์ และ LINE หลังชำระค่าจอง', 'I agree that the poster and our team can see my nickname, phone and LINE after I pay')}</label>
            <label className="chk" style={{ marginTop: 6 }}><input type="checkbox" checked={f.ack} onChange={set('ack')} /> <b>{t(`รับทราบว่าขอคืนเงินได้ภายใน ${p.holdH} ชม. หลังจองสำเร็จ เกินเวลาขอคืนไม่ได้ (ยกเว้นห้องเต็มหรือไม่ว่างแล้ว หรือเจ้าของยกเลิกการจอง)`, `I understand refunds are only possible within ${p.holdH} h after booking (except if the room is taken/unavailable or the owner cancels)`)}</b></label>
          </div>
          {err && <div className="err">{err}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button className="btn sec" style={{ flex: 1 }} onClick={() => setOpen(false)}>{t('ยกเลิก', 'Cancel')}</button>
            <button className="btn" style={{ flex: 2 }} disabled={busy} onClick={book}>{busy ? hx('กำลังล็อกห้อง...', 'Holding room...', 'กำลังล็อกบ้าน...', 'Holding house...') : t('ดำเนินการต่อ', 'Continue')}</button>
          </div>
        </div>}
      </div>
    </>
  );
}
