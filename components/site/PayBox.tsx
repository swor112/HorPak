'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { baht, errText } from '@/lib/db';
import PromptPayQR from './PromptPayQR';

type Props = { kind: 'owner_cycle' | 'resale_fee' | 'student_fee'; target: number | null; amount: number; label: string; uid: string; pending?: boolean };

const PROMPTPAY = process.env.NEXT_PUBLIC_PROMPTPAY_ID;

/**
 * ชำระเงิน: โอนพร้อมเพย์แล้วแนบสลิป → แอดมินตรวจ → ระบบเลื่อนสถานะให้อัตโนมัติ
 * ยอดที่แสดงเป็นแค่ข้อมูล · ยอดจริงฐานข้อมูลคำนวณเองตอนรับสลิป
 */
export default function PayBox({ kind, target, amount, label, uid, pending }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const ref = useMemo(() => 'HS' + Date.now().toString().slice(-6), []);
  const [open, setOpen] = useState(false);
  const [slip, setSlip] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);

  if (pending || sent) return <div className="alert lock-a">ส่งสลิปแล้ว · รอทีมงานตรวจสอบ (ยอดเงิน บัญชีผู้รับ และสลิปซ้ำ)</div>;
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>{label} · {baht(amount)} บาท</button>;

  const send = async () => {
    if (!slip) return setErr('กรุณาแนบสลิป');
    setErr(''); setBusy(true);
    try {
      const path = `${uid}/${kind}-${Date.now()}.${(slip.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const up = await sb.storage.from('slips').upload(path, slip, { contentType: slip.type });
      if (up.error) throw up.error;
      const { error } = await sb.rpc('submit_payment', { p_kind: kind, p_target: target, p_slip_path: path, p_ref: ref });
      if (error) throw error;
      setSent(true);
      router.refresh();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="box" style={{ marginTop: 8 }}>
      <h3>{label}</h3>
      <div className="amt">{baht(amount)} บาท</div>
      <PromptPayQR amount={amount} />
      <p className="note" style={{ textAlign: 'center' }}>
        {PROMPTPAY ? <>พร้อมเพย์ <b style={{ color: 'var(--ink)' }}>{PROMPTPAY}</b> (หอชัวร์) · สแกน QR ยอดจะขึ้นอัตโนมัติ</> : 'เลขพร้อมเพย์ของเว็บจะแสดงที่นี่ (ยังไม่ได้ตั้งค่า)'}<br />เลขอ้างอิง {ref}
      </p>
      <label htmlFor={`slip-${kind}-${target}`}>แนบสลิปการโอนเงิน</label>
      <input id={`slip-${kind}-${target}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setSlip(e.target.files?.[0] ?? null)} />
      {err && <div className="err">{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="btn sec" style={{ flex: 1 }} onClick={() => setOpen(false)}>ยกเลิก</button>
        <button className="btn" style={{ flex: 2 }} disabled={busy || !slip} onClick={send}>{busy ? 'กำลังส่ง...' : 'ส่งสลิป'}</button>
      </div>
    </div>
  );
}
