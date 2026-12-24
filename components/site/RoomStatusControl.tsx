'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshListings } from '@/lib/refresh-cache';
import { baht, errText, type RoomStatus } from '@/lib/db';
import { ROOM_L, fmtTimeL, pick as pickL } from '@/lib/i18n';
import { useT } from './LangProvider';

type Booking = { id: number; nickname: string; fee: number | null };
type Props = { roomId: number; roomNo: string; status: RoomStatus; booking: Booking | null; holdH: number; house?: boolean; reservedAt?: string | null };

/** ติดจองจากผู้จองที่ชำระแล้ว: เปลี่ยนสถานะได้หลังเวลานี้ (ตรงกับ set_room_status) · null = เปลี่ยนได้เลย */
export function statusLockedUntil(status: RoomStatus, hasBooking: boolean, reservedAt: string | null | undefined, holdH: number, now = Date.now()): number | null {
  if (status !== 'reserved' || !hasBooking || !reservedAt) return null;
  const until = Date.parse(reservedAt) + holdH * 3_600_000;
  return until > now ? until : null;
}

/**
 * เจ้าของโพสต์ตั้งสถานะห้องเอง: ว่าง / ติดจอง / เต็ม
 * ถ้ามีผู้จองที่ชำระค่าจองแล้ว แล้วจะเปลี่ยนเป็นเต็มหรือว่าง → แสดงข้อมูลติดต่อผู้จองให้แจ้งลูกค้าก่อน
 */
export default function RoomStatusControl({ roomId, roomNo, status, booking, holdH, house = false, reservedAt = null }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const [target, setTarget] = useState<RoomStatus | null>(null);
  const [contact, setContact] = useState<{ name: string; phone: string; line_id: string } | null>(null);
  const [told, setTold] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [contactErr, setContactErr] = useState('');
  const lockedUntil = statusLockedUntil(status, !!booking, reservedAt, holdH);
  // บ้านเช่านับเป็น "หลัง"
  const uth = house ? 'หลัง' : 'ห้อง';
  const nth = house ? 'บ้าน' : 'ห้อง';
  const uen = house ? 'house' : 'room';
  const Uen = house ? 'House' : 'Room';

  const run = async (st: RoomStatus, refund: boolean) => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('set_room_status', { p_room_id: roomId, p_status: st, p_refund: refund });
    setBusy(false);
    if (error) return setErr(errText(error, lang));
    setTarget(null); setTold(false);
    void refreshListings().catch(() => {}).finally(() => router.refresh());
  };

  const loadContact = async () => {
    if (!booking) return;
    setContactErr('');
    const { data, error } = await sb.rpc('get_request_contact', { p_id: booking.id });
    const row = (data as NonNullable<typeof contact>[] | null)?.[0];
    if (row) setContact(row); else setContactErr(errText(error, lang));
  };

  const pick = async (st: RoomStatus) => {
    if (st === status) return;
    setErr('');
    // มีผู้จองที่ชำระแล้ว: ต้องแจ้งลูกค้าก่อนเปลี่ยนเป็นเต็ม/ว่าง
    // ห้องเต็มอยู่ = ผู้จองเดิมได้ห้องไปแล้ว: เปิดรอบใหม่ การจองเดิมนับว่าสำเร็จ ไม่คืนเงิน
    if (booking && status === 'rented') {
      if (window.confirm(t(`${uth} ${roomNo} เต็มจากผู้จองคุณ${booking.nickname} · ตั้งเป็น "${st === 'available' ? 'ว่าง' : 'ติดจอง'}"? การจองเดิมนับว่าสำเร็จ (ไม่คืนเงิน)`,
        `${Uen} ${roomNo} was taken by ${booking.nickname}. Set it to "${st === 'available' ? 'Available' : 'Reserved'}"? That booking counts as completed (no refund).`))) run(st, false);
      return;
    }
    if (booking && st !== 'reserved') {
      setTarget(st); setTold(false);
      if (!contact) void loadContact();
      return;
    }
    const msg = st === 'rented' ? t(`ตั้ง${uth} ${roomNo} เป็น "เต็ม"? คนอื่นจะจองไม่ได้`, `Set ${uen} ${roomNo} to "Taken"? Others will not be able to book it.`)
      : st === 'reserved' ? t(`ตั้ง${uth} ${roomNo} เป็น "ติดจอง"? คนอื่นจะจองไม่ได้ (ครบ ${holdH} ชม. ระบบเปลี่ยนเป็นเต็มให้เอง)`, `Set ${uen} ${roomNo} to "Reserved"? Others will not be able to book it (after ${holdH} h it becomes Taken automatically).`)
      : t(`ตั้ง${uth} ${roomNo} เป็น "ว่าง"? คนอื่นจองได้ทันที`, `Set ${uen} ${roomNo} to "Available"? Others can book it right away.`);
    if (window.confirm(msg)) run(st, false);
  };

  return (
    <div>
      <div className="rstat" role="group" aria-label={t(`สถานะ${uth} ${roomNo}`, `${Uen} ${roomNo} status`)}>
        {(['available', 'reserved', 'rented'] as RoomStatus[]).map((st) => (
          <button key={st} type="button" disabled={busy || (lockedUntil !== null && st !== status)} className={`${st}${st === status ? ' on' : ''}`} aria-pressed={st === status} onClick={() => pick(st)}>{pickL(lang, ROOM_L[st])}</button>
        ))}
      </div>
      {lockedUntil !== null && <div className="note" style={{ marginTop: 4 }}>{t(`ติดจองอยู่ เปลี่ยนสถานะได้หลังครบ ${holdH} ชม. คือ ${fmtTimeL(lang, new Date(lockedUntil).toISOString())} · ถ้า${uth}ไม่ว่างจริง แจ้งลูกค้าให้กดขอคืนเงิน`, `Reserved. You can change the status after ${holdH} h, at ${fmtTimeL(lang, new Date(lockedUntil).toISOString())}. If the ${uen} is not actually free, ask the customer to request a refund.`)}</div>}
      {err && <div className="err">{err}</div>}

      <div className={`modal${target ? ' on' : ''}`} role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setTarget(null); }}>
        {target && booking && <div className="mbox">
          <h3 style={{ marginTop: 0 }}>{target === 'rented' ? t(`${uth} ${roomNo} เต็มแล้ว?`, `${Uen} ${roomNo} is taken?`) : t(`เปิด${uth} ${roomNo} ให้ว่าง?`, `Make ${uen} ${roomNo} available?`)}</h3>
          <div className="alert">{t(house ? 'บ้านหลังนี้มีลูกค้าจองและชำระค่าจองแล้ว' : 'ห้องนี้มีลูกค้าจองและชำระค่าจองแล้ว', `A customer has booked this ${uen} and paid`)} <b>{t(`${baht(booking.fee)} บาท`, `฿${baht(booking.fee)}`)}</b>
            {target === 'rented' ? t(house ? ' ถ้าบ้านมีผู้เช่าจากที่อื่นแล้ว กรุณาติดต่อแจ้งลูกค้าก่อน ระบบจะคืนค่าจองให้ลูกค้าเต็มจำนวน' : ' ถ้าห้องเต็มจากที่อื่น กรุณาติดต่อแจ้งลูกค้าก่อน ระบบจะคืนค่าจองให้ลูกค้าเต็มจำนวน', '. If it was taken elsewhere, please tell the customer first; their fee is refunded in full.') : t(` การเปิด${nth}ให้ว่างจะยกเลิกการจองนี้ กรุณาติดต่อแจ้งลูกค้าก่อน ระบบจะคืนค่าจองให้ลูกค้าเต็มจำนวน`, '. Making it available cancels this booking. Please tell the customer first; their fee is refunded in full.')}</div>
          <div className="lock open">
            <div className="row"><span>{t('ลูกค้า', 'Customer')}</span><span>{contact?.name ?? booking.nickname}</span></div>
            {contactErr ? <div className="err">{contactErr} <button type="button" className="linkbtn" onClick={loadContact}>{t('ลองใหม่', 'Try again')}</button></div> : <>
              <div className="row"><span>{t('โทร', 'Phone')}</span><span>{contact ? <a href={`tel:${contact.phone}`}>{contact.phone}</a> : '...'}</span></div>
              <div className="row"><span>LINE</span><span>{contact ? contact.line_id || '-' : '...'}</span></div>
            </>}
          </div>
          <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={told} onChange={(e) => setTold(e.target.checked)} /> {t('ติดต่อแจ้งลูกค้าแล้ว', 'I have told the customer')}</label>
          {err && <div className="err">{err}</div>}
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            {target === 'rented' && <>
              <button className="btn" disabled={busy || !told} onClick={() => run('rented', true)}>{t(`${nth}เต็ม ลูกค้าไม่ได้${nth} · คืนเงินลูกค้า`, 'Taken, customer did not get it · refund customer')}</button>
              <button className="btn sec" disabled={busy} onClick={() => run('rented', false)}>{t('ลูกค้าคนนี้เข้าอยู่แล้ว (ไม่ต้องคืนเงิน)', 'This customer moved in (no refund)')}</button>
            </>}
            {target === 'available' && <button className="btn" disabled={busy || !told} onClick={() => run('available', true)}>{t(`ยกเลิกการจอง · คืนเงินลูกค้า · เปิด${nth}ว่าง`, 'Cancel booking · refund · make available')}</button>}
            <button className="btn sec" onClick={() => setTarget(null)}>{t('ยังไม่เปลี่ยน', 'Keep as is')}</button>
          </div>
        </div>}
      </div>
    </div>
  );
}
