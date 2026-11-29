'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { CANCEL_REASONS, MONTHS } from '@/lib/config';
import { baht, errText, fmtTime, type RequestRow } from '@/lib/db';

type Props = {
  loggedIn: boolean; isOwner: boolean; banned: boolean; postId: number; roomId: number; roomNo: string;
  roomAvailable: boolean; locked: boolean; myReq: RequestRow | null; activeCount: number; maxReq: number;
  fee: number; ownerWindowH: number; others: { id: number; label: string; price: number }[];
  againAt: string | null;
};

const left = (ms: number) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} นาที` : ''}` : `${m} นาที`;
};

/** นับถอยหลังเวลาที่ขอห้องเดิมซ้ำได้ (อัปเดตทุก 30 วินาที) */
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

/** กล่องขอติดต่อ (นักศึกษา): ขอ → ล็อกห้อง → รอผู้ลงประกาศจ่าย → นักศึกษาจ่าย → เห็นข้อมูลติดต่อ */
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

  const months = useMemo(() => {
    const now = new Date();
    return [0, 1, 2, 3, 4, 5].map((i) => { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); return `${MONTHS[d.getMonth()]} ${(d.getFullYear() + 543) % 100}`; });
  }, []);

  // เปิดฟอร์มขอติดต่อ: ใส่ชื่อ/เบอร์/LINE ที่กรอกตอนสมัครให้ก่อน (แก้ได้)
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

  const run = async (fn: () => PromiseLike<{ error: unknown }>) => {
    setErr(''); setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) return setErr(errText(error));
    setOpen(false);
    router.refresh();
  };

  const othersList = p.others.length > 0 && (
    <div className="sug"><div className="note" style={{ margin: 0 }}>ห้องอื่นในหอนี้ที่ยังว่าง</div>
      {p.others.map((o) => <Link key={o.id} href={`/p/${p.postId}?room=${o.id}`}><span>{o.label}</span><b>{baht(o.price)} บ.</b></Link>)}</div>
  );

  if (p.isOwner) return <div className="alert">ประกาศนี้เป็นของคุณ <Link href="/seller">จัดการประกาศ</Link></div>;
  if (!p.loggedIn) {
    if (!p.roomAvailable) return <><button className="btn" disabled style={{ width: '100%' }}>ห้องนี้ไม่ว่างแล้ว</button>{othersList}</>;
    if (p.locked) return <><div className="alert lock-a"><b>มีผู้สนใจกำลังติดต่อห้องนี้</b><br />ถ้าไม่ได้ข้อสรุป ห้องจะกลับมาให้ขอได้อีกครั้ง</div>{othersList}</>;
    return <Link className="btn" style={{ width: '100%', display: 'flex', justifyContent: 'center' }} href={`/login?next=/p/${p.postId}?room=${p.roomId}`}>เข้าสู่ระบบเพื่อขอติดต่อ</Link>;
  }

  const r = p.myReq;
  const bannedNote = p.banned && <div className="alert red">บัญชีถูกระงับ ขอติดต่อไม่ได้ <Link href="/support">คุยกับทีมงาน</Link></div>;
  if (r?.status === 'open' || (r?.status === 'expired' && r.discount_code)) return (
    <div className="lock open">
      <div style={{ fontWeight: 600, marginBottom: 6 }}>ติดต่อได้แล้ว</div>
      {contact ? <>
        <div className="row"><span>ผู้ลงประกาศ</span><span>{contact.name}</span></div>
        <div className="row"><span>โทรศัพท์</span><span>{contact.phone}</span></div>
        <div className="row"><span>LINE</span><span>{contact.line_id}</span></div>
        <div className="perk" style={{ marginTop: 8 }}><div style={{ fontWeight: 600 }}>รหัสส่วนลด</div><code>{contact.discount_code}</code></div>
        <div className="alert" style={{ marginTop: 8 }}>ตอนโอนค่าห้อง ชื่อบัญชีปลายทางต้องเป็น <b>{contact.name}</b> ถ้าไม่ตรงอย่าเพิ่งโอน แล้ว<Link href="/support">แจ้งทีมงาน</Link></div>
      </> : <p className="note">กำลังโหลด...</p>}
    </div>
  );

  if (r && (r.status === 'wait' || r.status === 'stpay')) {
    const cancel = (
      <div style={{ marginTop: 10 }}>
        <label htmlFor="cr">ไม่สนใจแล้ว? เลือกเหตุผลเพื่อยกเลิก</label>
        <select id="cr" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}>
          <option value="">เลือกเหตุผล</option>{CANCEL_REASONS.map((x) => <option key={x}>{x}</option>)}
        </select>
        <button className="btn sec" disabled={!cancelReason || busy} style={{ width: '100%', marginTop: 8 }}
          onClick={() => run(() => sb.rpc('cancel_request', { p_id: r.id, p_reason: cancelReason }))}>ยกเลิกคำขอ</button>
      </div>
    );
    return r.status === 'wait' ? (
      <div>
        <div className="alert lock-a">กันห้อง {p.roomNo} ไว้ให้คุณแล้ว ระหว่างนี้คนอื่นขอห้องนี้ไม่ได้</div>
        <ol className="steps">
          <li className="done"><i>1</i><span>ส่งคำขอแล้ว</span></li>
          <li className="now"><i>2</i><span>รอเจ้าของยืนยัน (ถึง {fmtTime(r.owner_deadline!)})</span></li>
          <li><i>3</i><span>ชำระค่าบริการ {baht(p.fee)} บาท</span></li>
          <li><i>4</i><span>เห็นเบอร์และ LINE ของกันและกัน</span></li>
        </ol>
        <p className="note">ยังไม่ต้องจ่ายอะไร ถ้าเจ้าของไม่ตอบทันเวลา ระบบคืนสิทธิ์ให้เอง</p>
        {err && <div className="err">{err}</div>}{cancel}
      </div>
    ) : (
      <div>
        <div className="alert ok">เจ้าของยืนยันแล้วว่าห้องยังว่าง ชำระ {baht(p.fee)} บาท ภายใน {fmtTime(r.student_deadline!)}</div>
        <Link className="btn" href="/mine" style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>ไปชำระค่าบริการ</Link>
        {err && <div className="err">{err}</div>}{cancel}
      </div>
    );
  }

  const expiredNote = r?.status === 'expired' && (
    <div className="alert">{r.expire_reason === 'student' ? 'คำขอก่อนหน้าหมดอายุเพราะไม่ได้ชำระทันเวลา' : 'เจ้าของไม่ตอบคำขอก่อนหน้าทันเวลา ขอใหม่ได้'}</div>
  );
  if (!p.roomAvailable) return <>{expiredNote}<button className="btn" disabled style={{ width: '100%' }}>ห้องนี้ไม่ว่างแล้ว</button>{othersList}</>;
  if (p.locked) return <>{expiredNote}<div className="alert lock-a"><b>มีผู้สนใจกำลังติดต่อห้องนี้</b><br />ถ้าไม่ได้ข้อสรุป ห้องจะกลับมาให้ขอได้อีกครั้ง</div>{othersList}</>;

  if (p.banned) return <>{expiredNote}{bannedNote}</>;
  const full = p.activeCount >= p.maxReq;
  if (!open) return (
    <>
      {expiredNote}
      {waitMs > 0 ? <>
        <button className="btn" style={{ width: '100%' }} disabled>ขอห้องนี้ซ้ำได้อีกใน {left(waitMs)}</button>
        <p className="note">คุณเพิ่งขอห้องนี้ไป เพื่อให้คนอื่นมีโอกาสขอด้วย ห้องเดิมขอซ้ำได้เมื่อครบเวลา ระหว่างนี้ขอห้องอื่นได้ตามปกติ</p>
        {othersList}
      </> : <>
      <button className="btn" style={{ width: '100%' }} disabled={full} onClick={() => setOpen(true)}>{full ? `ขอค้างไว้ครบ ${p.maxReq} ห้องแล้ว` : `ขอติดต่อห้อง ${p.roomNo}`}</button>
      <p className="note">กดขอฟรี ค่าบริการ {baht(p.fee)} บาท จ่ายหลังเจ้าของยืนยันว่าห้องว่าง เจ้าของมีเวลาตอบ {p.ownerWindowH} ชม. (นับเฉพาะ 08:00–20:00)</p>
      </>}
    </>
  );

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });
  const send = () => {
    if (!f.nick.trim() || !f.phone.trim() || !f.line.trim() || !f.ok) return setErr('กรอกชื่อเล่น เบอร์โทร LINE ID แล้วติ๊กช่องยินยอมก่อน');
    run(() => sb.rpc('create_request', { p_room_id: p.roomId, p_nickname: f.nick, p_phone: f.phone, p_line: f.line, p_move: f.move || months[0], p_budget: f.budget }));
  };
  return (
    <div>
      <h3>ขอติดต่อห้อง {p.roomNo}</h3>
      <label htmlFor="mNick">ชื่อเล่น <em>*</em></label><input id="mNick" maxLength={40} value={f.nick} onChange={set('nick')} />
      <div className="grid2" style={{ margin: '10px 0' }}>
        <div><label htmlFor="mPhone">เบอร์โทร <em>*</em></label><input id="mPhone" type="tel" inputMode="tel" maxLength={20} value={f.phone} onChange={set('phone')} /></div>
        <div><label htmlFor="mLine">LINE ID <em>*</em></label><input id="mLine" maxLength={50} value={f.line} onChange={set('line')} /></div>
        <div><label htmlFor="mMove">ย้ายเข้าเดือน</label><select id="mMove" value={f.move} onChange={set('move')}>{months.map((m) => <option key={m}>{m}</option>)}</select></div>
        <div><label htmlFor="mBud">งบต่อเดือน</label><select id="mBud" value={f.budget} onChange={set('budget')}>{['ไม่ระบุ', 'ไม่เกิน 2,500', '2,500–3,000', '3,000–3,500', '3,500 ขึ้นไป'].map((b) => <option key={b}>{b}</option>)}</select></div>
      </div>
      <label className="chk"><input type="checkbox" checked={f.ok} onChange={set('ok')} /> ส่งชื่อเล่นกับความต้องการนี้ให้เจ้าของ และให้เจ้าของเห็นเบอร์/LINE เมื่อชำระครบแล้ว</label>
      {err && <div className="err">{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="btn sec" style={{ flex: 1 }} onClick={() => setOpen(false)}>ยกเลิก</button>
        <button className="btn" style={{ flex: 2 }} disabled={busy} onClick={send}>{busy ? 'กำลังส่ง...' : 'ส่งคำขอ'}</button>
      </div>
    </div>
  );
}
