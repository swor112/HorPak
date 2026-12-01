'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { CANCEL_REASONS, MONTHS } from '@/lib/config';
import { baht, errText, type RequestRow, type RoomStatus } from '@/lib/db';
import BookingPay, { BookingTerms } from '@/components/site/BookingPay';

type Props = {
  loggedIn: boolean; isOwner: boolean; banned: boolean; postId: number; roomId: number; roomNo: string; resale: boolean;
  roomAvailable: boolean; locked: boolean; roomStatus: RoomStatus; holdH: number; myReq: RequestRow | null; activeCount: number; maxReq: number;
  fee: number; ratePct: number; payMin: number; uid: string | null; pendingSlip: boolean;
  others: { id: number; label: string; price: number }[]; againAt: string | null;
};

const left = (ms: number) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} นาที` : ''}` : `${m} นาที`;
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
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ nick: '', phone: '', line: '', move: '', budget: 'ไม่ระบุ', ok: false });
  const [cancelReason, setCancelReason] = useState('');
  const [contact, setContact] = useState<{ name: string; phone: string; line_id: string; discount_code: string } | null>(null);
  const waitMs = useCountdown(p.againAt);
  const what = p.resale ? 'สัญญา' : 'ห้อง';

  const months = useMemo(() => {
    const now = new Date();
    return [0, 1, 2, 3, 4, 5].map((i) => { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); return `${MONTHS[d.getMonth()]} ${(d.getFullYear() + 543) % 100}`; });
  }, []);

  // เปิดหน้าแจ้งยอด: ใส่ชื่อ/เบอร์/LINE ที่กรอกตอนสมัครให้ก่อน (แก้ได้)
  useEffect(() => {
    if (!open || !p.loggedIn) return;
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const { data } = await sb.from('profiles').select('nickname,phone,line_id').eq('id', user.id).single();
      if (data) setF((v) => ({ ...v, nick: v.nick || (data.nickname ?? '').slice(0, 40), phone: v.phone || (data.phone ?? ''), line: v.line || (data.line_id ?? '') }));
    })();
  }, [open, p.loggedIn, sb]);

  useEffect(() => {
    if (!p.myReq?.discount_code) return;
    sb.rpc('get_request_contact', { p_id: p.myReq.id }).then(({ data }) => setContact((data as typeof contact[] | null)?.[0] ?? null));
  }, [sb, p.myReq]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  const othersList = p.others.length > 0 && (
    <div className="sug"><div className="note" style={{ margin: 0 }}>ห้องอื่นในหอนี้ที่ยังว่าง</div>
      {p.others.map((o) => <Link key={o.id} href={`/p/${p.postId}?room=${o.id}`}><span>{o.label}</span><b>{baht(o.price)} บ.</b></Link>)}</div>
  );
  const booked = p.roomStatus !== 'available';
  const takenLabel = p.roomStatus === 'rented' ? `${what}นี้เต็มแล้ว` : p.roomStatus === 'reserved' ? `${what}นี้ติดจองแล้ว` : `${what}นี้ไม่ว่างแล้ว`;
  const lockedNote = <div className="alert lock-a"><b>มีผู้สนใจกำลังจองห้องนี้</b><br />ถ้าไม่ได้ชำระค่าจอง ห้องจะกลับมาให้จองได้อีกครั้ง</div>;

  if (p.isOwner) return <div className="alert">ประกาศนี้เป็นของคุณ <Link href="/seller">จัดการประกาศ</Link></div>;
  if (!p.loggedIn) {
    if (!p.roomAvailable || booked) return <><button className="btn" disabled style={{ width: '100%' }}>{takenLabel}</button>{othersList}</>;
    if (p.locked) return <>{lockedNote}{othersList}</>;
    return <>
      <Link className="btn" style={{ width: '100%', display: 'flex', justifyContent: 'center' }} href={`/login?next=/p/${p.postId}?room=${p.roomId}`}>เข้าสู่ระบบเพื่อจอง{what}</Link>
      <p className="note">ค่าจอง {p.ratePct}% = {baht(p.fee)} บาท ใช้ลด{p.resale ? 'ค่าสัญญา' : 'ค่าห้อง'}ได้ ห้องเต็มคืนเงินเต็มจำนวน</p>
    </>;
  }

  const r = p.myReq;
  if (r?.status === 'open') return (
    <>
      <div className="lock open">
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>คุณจอง{p.resale ? 'สัญญานี้' : `ห้อง ${p.roomNo}`}แล้ว · ติดจอง</div>
        <div className="note" style={{ margin: '0 0 6px' }}>ติดต่อเจ้าของโพสต์ได้เลย</div>
        {contact ? <>
          <div className="row"><span>ผู้ลงประกาศ</span><span>{contact.name}</span></div>
          <div className="row"><span>โทรศัพท์</span><span><a href={`tel:${contact.phone}`}>{contact.phone}</a></span></div>
          <div className="row"><span>LINE</span><span>{contact.line_id}</span></div>
        </> : <p className="note">กำลังโหลด...</p>}
        <div className="row" style={{ marginTop: 6 }}><span>ค่าจองที่ชำระแล้ว</span><span>{baht(r.student_fee)} บาท</span></div>
        <div className="perk" style={{ marginTop: 8 }}><div style={{ fontWeight: 600 }}>รหัสการจอง</div><code>{contact?.discount_code ?? r.discount_code}</code>
          <div className="note" style={{ margin: '4px 0 0' }}>แจ้งรหัสนี้กับเจ้าของหอ ค่าจอง {baht(r.student_fee)} บาทใช้ลด{p.resale ? 'ค่าสัญญา' : 'ค่าห้อง'}ได้</div></div>
        {contact && <div className="alert" style={{ marginTop: 8 }}>ตอนโอน{p.resale ? 'ค่าสัญญา' : 'ค่าห้อง'} ชื่อบัญชีปลายทางต้องเป็น <b>{contact.name}</b> ถ้าไม่ตรงอย่าเพิ่งโอน แล้ว<Link href="/support">แจ้งทีมงาน</Link></div>}
        <p className="note">ห้องเต็ม เกิดข้อผิดพลาด หรือไม่พอใจ <Link href="/support">ขอคืนเงินเต็มจำนวน</Link> ภายใน {p.holdH} ชม. ถ้าไม่ขอคืน ระบบถือว่าตกลงเข้าพักและขึ้นห้องเต็ม</p>
      </div>
      {othersList}
    </>
  );
  if (r?.status === 'expired' && r.discount_code) return (
    <>
      <div className="alert"><b>การจองนี้ถูกยกเลิก เพราะห้องไม่ว่างแล้ว</b><br />ทีมงานจะคืนค่าจอง {baht(r.student_fee)} บาทเต็มจำนวน ติดตามได้ที่ <Link href="/support">ขอความช่วยเหลือ</Link></div>
      {othersList}
    </>
  );

  if (r?.status === 'stpay') return (
    <div>
      <BookingPay requestId={r.id} amount={r.student_fee ?? p.fee} deadline={r.student_deadline!} uid={p.uid!} resale={p.resale} pending={p.pendingSlip} />
      {!p.pendingSlip && (
        <div style={{ marginTop: 10 }}>
          <label htmlFor="cr">ไม่จองแล้ว? เลือกเหตุผลเพื่อยกเลิก (ยังไม่ได้โอน)</label>
          <select id="cr" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}>
            <option value="">เลือกเหตุผล</option>{CANCEL_REASONS.map((x) => <option key={x}>{x}</option>)}
          </select>
          <button className="btn sec" disabled={!cancelReason || busy} style={{ width: '100%', marginTop: 8 }}
            onClick={async () => {
              setBusy(true); setErr('');
              const { error } = await sb.rpc('cancel_request', { p_id: r.id, p_reason: cancelReason });
              setBusy(false);
              if (error) setErr(errText(error)); else router.refresh();
            }}>ยกเลิกการจอง</button>
          {err && <div className="err">{err}</div>}
        </div>
      )}
    </div>
  );

  const expiredNote = r?.status === 'expired' && (
    <div className="alert">{r.expire_reason === 'student' ? 'การจองก่อนหน้าหมดเวลาเพราะยังไม่ได้ชำระค่าจอง จองใหม่ได้' : r.expire_reason === 'system' ? 'เว็บเปลี่ยนวิธีจองแล้ว กดจองใหม่ได้เลย' : 'การจองก่อนหน้าสิ้นสุดแล้ว'}</div>
  );
  if (!p.roomAvailable || booked) return <>{expiredNote}<button className="btn" disabled style={{ width: '100%' }}>{takenLabel}</button>{othersList}</>;
  if (p.locked) return <>{expiredNote}{lockedNote}{othersList}</>;
  if (p.banned) return <>{expiredNote}<div className="alert red">บัญชีถูกระงับ จองไม่ได้ <Link href="/support">คุยกับทีมงาน</Link></div></>;

  const full = p.activeCount >= p.maxReq;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });
  const book = async () => {
    if (!f.nick.trim() || !f.phone.trim() || !f.line.trim() || !f.ok) return setErr('กรอกชื่อเล่น เบอร์โทร LINE ID แล้วติ๊กช่องยินยอมก่อน');
    setErr(''); setBusy(true);
    const { error } = await sb.rpc('create_request', { p_room_id: p.roomId, p_nickname: f.nick, p_phone: f.phone, p_line: f.line, p_move: f.move || months[0], p_budget: f.budget });
    setBusy(false);
    if (error) return setErr(errText(error));
    setOpen(false);
    router.refresh(); // กลับมาเป็นสถานะรอชำระ → แสดงหน้า QR
  };

  return (
    <>
      {expiredNote}
      {waitMs > 0 ? <>
        <button className="btn" style={{ width: '100%' }} disabled>จองห้องนี้ซ้ำได้อีกใน {left(waitMs)}</button>
        <p className="note">คุณเพิ่งจองห้องนี้ไป เพื่อให้คนอื่นมีโอกาสจองด้วย ห้องเดิมจองซ้ำได้เมื่อครบเวลา ระหว่างนี้จองห้องอื่นได้ตามปกติ</p>
        {othersList}
      </> : <>
        <button className="btn" style={{ width: '100%' }} disabled={full} onClick={() => { setErr(''); setOpen(true); }}>
          {full ? `จองค้างชำระครบ ${p.maxReq} ห้องแล้ว` : p.resale ? 'จองสัญญานี้' : `จองห้อง ${p.roomNo}`}
        </button>
        <p className="note">ค่าจอง {p.ratePct}% = <b style={{ color: 'var(--ink)' }}>{baht(p.fee)} บาท</b> ใช้ลด{p.resale ? 'ค่าสัญญา' : 'ค่าห้อง'}ได้ · ห้องเต็มคืนเงินเต็มจำนวน</p>
      </>}

      <div className={`modal${open ? ' on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="bkT" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
        {open && <div className="mbox">
          <h3 id="bkT" style={{ margin: '0 0 4px' }}>ชำระ {p.ratePct}% เพื่อจอง{p.resale ? 'สัญญานี้' : `ห้อง ${p.roomNo}`}</h3>
          <div className="amt">{baht(p.fee)} บาท</div>
          <p className="note" style={{ textAlign: 'center', marginTop: 0 }}>{p.ratePct}% ของ{p.resale ? 'มูลค่าสัญญา' : 'ค่าห้องต่อเดือน'} · ยอดนี้ล็อกไว้แล้ว</p>
          <BookingTerms amount={p.fee} resale={p.resale} />
          <p className="note">กดดำเนินการต่อแล้ว ระบบล็อกห้องไว้ให้ {p.payMin} นาที เพื่อสแกน QR ชำระ</p>

          <div style={{ borderTop: '1px dashed var(--line)', margin: '12px 0', paddingTop: 12 }}>
            <div className="note" style={{ margin: '0 0 8px' }}>ข้อมูลของคุณ (เจ้าของโพสต์และทีมงานเห็นหลังชำระค่าจอง)</div>
            <label htmlFor="mNick">ชื่อเล่น <em>*</em></label><input id="mNick" maxLength={40} value={f.nick} onChange={set('nick')} />
            <div className="grid2" style={{ margin: '10px 0' }}>
              <div><label htmlFor="mPhone">เบอร์โทร <em>*</em></label><input id="mPhone" type="tel" inputMode="tel" maxLength={20} value={f.phone} onChange={set('phone')} /></div>
              <div><label htmlFor="mLine">LINE ID <em>*</em></label><input id="mLine" maxLength={50} value={f.line} onChange={set('line')} /></div>
              <div><label htmlFor="mMove">ย้ายเข้าเดือน</label><select id="mMove" value={f.move} onChange={set('move')}>{months.map((m) => <option key={m}>{m}</option>)}</select></div>
              <div><label htmlFor="mBud">งบต่อเดือน</label><select id="mBud" value={f.budget} onChange={set('budget')}>{['ไม่ระบุ', 'ไม่เกิน 2,500', '2,500–3,000', '3,000–3,500', '3,500 ขึ้นไป'].map((b) => <option key={b}>{b}</option>)}</select></div>
            </div>
            <label className="chk"><input type="checkbox" checked={f.ok} onChange={set('ok')} /> ยินยอมให้เจ้าของโพสต์และทีมงานเห็นชื่อเล่น เบอร์ และ LINE หลังชำระค่าจอง</label>
          </div>
          {err && <div className="err">{err}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button className="btn sec" style={{ flex: 1 }} onClick={() => setOpen(false)}>ยกเลิก</button>
            <button className="btn" style={{ flex: 2 }} disabled={busy} onClick={book}>{busy ? 'กำลังล็อกห้อง...' : 'ดำเนินการต่อ'}</button>
          </div>
        </div>}
      </div>
    </>
  );
}
