'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const AUD = { sellers: 'คนลงประกาศที่ยืนยันตัวตนแล้วทุกคน', owner: 'เจ้าของหอ (มีประกาศหอให้เช่า)', resale: 'คนขายต่อสัญญา (มีประกาศขายต่อ)' } as const;
type Aud = keyof typeof AUD | 'user';

async function call(sb: ReturnType<typeof createClient>, body: Record<string, unknown>) {
  const { data, error } = await sb.functions.invoke('line', { body });
  if (error) {
    let m = error.message;
    try { m = (await (error as { context?: Response }).context?.json())?.error ?? m; } catch { /* */ }
    throw new Error(m);
  }
  return data;
}

/** แอดมินส่ง LINE เอง: เลือกกลุ่ม → ดูจำนวนคนรับและโควตา → ยืนยันส่ง */
export default function LineAdmin({ userId, userLabel }: { userId?: string; userLabel?: string }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [aud, setAud] = useState<Aud>(userId ? 'user' : 'sellers');
  const [msg, setMsg] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [quota, setQuota] = useState<{ configured: boolean; limit: number | null; used: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => { if (!userId) call(sb, { action: 'quota' }).then(setQuota).catch(() => setQuota(null)); }, [sb, userId]);
  useEffect(() => {
    setCount(null); setConfirm(false);
    call(sb, { action: 'broadcast', audience: aud, user_id: userId, preview: true }).then((d) => setCount(d.count)).catch((e) => setErr(e.message));
  }, [sb, aud, userId]);

  const left = quota?.limit != null ? quota.limit - quota.used : null;
  const send = async () => {
    setBusy(true); setErr(''); setDone('');
    try {
      const d = await call(sb, { action: 'broadcast', audience: aud, user_id: userId, message: msg });
      setDone(`ส่งแล้ว ${d.sent} จาก ${d.total} คน${d.errors?.length ? ` (ผิดพลาด: ${d.errors[0]})` : ''}`);
      setMsg(''); setConfirm(false);
      router.refresh();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <div>
      {!userId && quota && (
        <p className="note" style={{ marginTop: 0 }}>
          {!quota.configured ? 'ยังไม่ได้ตั้งค่า LINE OA (LINE_MESSAGING_TOKEN) ส่งไม่ได้จนกว่าจะตั้งค่า'
            : quota.limit == null ? `เดือนนี้ใช้ไป ${quota.used.toLocaleString('th-TH')} ข้อความ (แพ็กเกจไม่จำกัด)`
            : `โควตาเดือนนี้ ใช้ไป ${quota.used.toLocaleString('th-TH')} / ${quota.limit.toLocaleString('th-TH')} ข้อความ · เหลือ ${left!.toLocaleString('th-TH')}`}
        </p>
      )}
      {userId ? <p className="note" style={{ marginTop: 0 }}>ส่งถึง {userLabel}</p> : <>
        <label htmlFor="laud">ส่งถึง</label>
        <select id="laud" value={aud} onChange={(e) => setAud(e.target.value as Aud)}>
          {Object.entries(AUD).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
      </>}
      <p className="note">{count == null ? 'กำลังนับผู้รับ...' : count === 0 ? 'ไม่มีผู้รับ (ต้องเชื่อม LINE และยังเป็นเพื่อนกับ OA)' : `ผู้รับ ${count} คน (นับเฉพาะคนที่เชื่อม LINE และยังเป็นเพื่อนกับ OA)`}</p>
      <label htmlFor="lmsg" style={{ marginTop: 8 }}>ข้อความ</label>
      <textarea id="lmsg" rows={4} maxLength={1000} value={msg} onChange={(e) => { setMsg(e.target.value); setConfirm(false); }}
        placeholder="เช่น ปิดปรับปรุงระบบคืนนี้ 23:00–24:00 น. ระหว่างนี้ยังรับคำขอได้ตามปกติ" />
      <div className="note" style={{ textAlign: 'right', margin: '2px 0 0' }}>{msg.length}/1,000</div>
      {left != null && count != null && count > left && <div className="err">โควตาเหลือ {left} ข้อความ ไม่พอสำหรับ {count} คน ข้อความบางส่วนจะส่งไม่ถึง</div>}
      {!confirm ? (
        <button className="btn" style={{ marginTop: 8 }} disabled={!msg.trim() || !count} onClick={() => setConfirm(true)}>ตรวจสอบก่อนส่ง</button>
      ) : (
        <div className="alert" style={{ marginTop: 8 }}>
          <b>ยืนยันส่ง LINE ถึง {count} คน</b> ใช้โควตา {count} ข้อความ ส่งแล้วยกเลิกไม่ได้
          <div className="adm-act" style={{ marginTop: 8 }}>
            <button className="btn" disabled={busy} onClick={send}>{busy ? 'กำลังส่ง...' : 'ยืนยันส่ง'}</button>
            <button className="btn sec" onClick={() => setConfirm(false)}>แก้ข้อความ</button>
          </div>
        </div>
      )}
      {err && <div className="err">{err}</div>}
      {done && <div className="okmsg">{done}</div>}
    </div>
  );
}
