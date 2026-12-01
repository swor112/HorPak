'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ROOM_STATUS, baht, errText, type RoomStatus } from '@/lib/db';

type Booking = { id: number; nickname: string; fee: number | null };
type Props = { roomId: number; roomNo: string; status: RoomStatus; booking: Booking | null; holdH: number };

/**
 * เจ้าของโพสต์ตั้งสถานะห้องเอง: ว่าง / ติดจอง / เต็ม
 * ถ้ามีผู้จองที่ชำระค่าจองแล้ว แล้วจะเปลี่ยนเป็นเต็มหรือว่าง → แสดงข้อมูลติดต่อผู้จองให้แจ้งลูกค้าก่อน
 */
export default function RoomStatusControl({ roomId, roomNo, status, booking, holdH }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [target, setTarget] = useState<RoomStatus | null>(null);
  const [contact, setContact] = useState<{ name: string; phone: string; line_id: string } | null>(null);
  const [told, setTold] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async (st: RoomStatus, refund: boolean) => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('set_room_status', { p_room_id: roomId, p_status: st, p_refund: refund });
    setBusy(false);
    if (error) return setErr(errText(error));
    setTarget(null); setTold(false);
    router.refresh();
  };

  const pick = async (st: RoomStatus) => {
    if (st === status) return;
    setErr('');
    // มีผู้จองที่ชำระแล้ว: ต้องแจ้งลูกค้าก่อนเปลี่ยนเป็นเต็ม/ว่าง
    if (booking && st !== 'reserved') {
      setTarget(st); setTold(false);
      if (!contact) {
        const { data } = await sb.rpc('get_request_contact', { p_id: booking.id });
        setContact((data as typeof contact[] | null)?.[0] ?? null);
      }
      return;
    }
    const msg = st === 'rented' ? `ตั้งห้อง ${roomNo} เป็น "เต็ม"? คนอื่นจะจองไม่ได้`
      : st === 'reserved' ? `ตั้งห้อง ${roomNo} เป็น "ติดจอง"? คนอื่นจะจองไม่ได้ (ครบ ${holdH} ชม. ระบบเปลี่ยนเป็นเต็มให้เอง)`
      : `ตั้งห้อง ${roomNo} เป็น "ว่าง"? คนอื่นจองได้ทันที`;
    if (window.confirm(msg)) run(st, false);
  };

  return (
    <div>
      <div className="rstat" role="group" aria-label={`สถานะห้อง ${roomNo}`}>
        {(['available', 'reserved', 'rented'] as RoomStatus[]).map((st) => (
          <button key={st} type="button" disabled={busy} className={`${st}${st === status ? ' on' : ''}`} aria-pressed={st === status} onClick={() => pick(st)}>{ROOM_STATUS[st]}</button>
        ))}
      </div>
      {err && <div className="err">{err}</div>}

      <div className={`modal${target ? ' on' : ''}`} role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setTarget(null); }}>
        {target && booking && <div className="mbox">
          <h3 style={{ marginTop: 0 }}>{target === 'rented' ? `ห้อง ${roomNo} เต็มแล้ว?` : `เปิดห้อง ${roomNo} ให้ว่าง?`}</h3>
          <div className="alert">ห้องนี้มีลูกค้าจองและชำระค่าจองแล้ว <b>{baht(booking.fee)} บาท</b>
            {target === 'rented' ? ' ถ้าห้องเต็มจากที่อื่น กรุณาติดต่อแจ้งลูกค้าก่อน ระบบจะคืนค่าจองให้ลูกค้าเต็มจำนวน' : ' การเปิดห้องให้ว่างจะยกเลิกการจองนี้ กรุณาติดต่อแจ้งลูกค้าก่อน ระบบจะคืนค่าจองให้ลูกค้าเต็มจำนวน'}</div>
          <div className="lock open">
            <div className="row"><span>ลูกค้า</span><span>{contact?.name ?? booking.nickname}</span></div>
            <div className="row"><span>โทร</span><span>{contact ? <a href={`tel:${contact.phone}`}>{contact.phone}</a> : '...'}</span></div>
            <div className="row"><span>LINE</span><span>{contact?.line_id ?? '...'}</span></div>
          </div>
          <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={told} onChange={(e) => setTold(e.target.checked)} /> ติดต่อแจ้งลูกค้าแล้ว</label>
          {err && <div className="err">{err}</div>}
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            {target === 'rented' && <>
              <button className="btn" disabled={busy || !told} onClick={() => run('rented', true)}>ห้องเต็ม ลูกค้าไม่ได้ห้อง · คืนเงินลูกค้า</button>
              <button className="btn sec" disabled={busy} onClick={() => run('rented', false)}>ลูกค้าคนนี้เข้าพักแล้ว (ไม่ต้องคืนเงิน)</button>
            </>}
            {target === 'available' && <button className="btn" disabled={busy || !told} onClick={() => run('available', true)}>ยกเลิกการจอง · คืนเงินลูกค้า · เปิดห้องว่าง</button>}
            <button className="btn sec" onClick={() => setTarget(null)}>ยังไม่เปลี่ยน</button>
          </div>
        </div>}
      </div>
    </div>
  );
}
