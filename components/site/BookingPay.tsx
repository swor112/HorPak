'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { baht, errText, fmtTime } from '@/lib/db';
import PromptPayQR from './PromptPayQR';

const PROMPTPAY = process.env.NEXT_PUBLIC_PROMPTPAY_ID;

/** ข้อความกำกับค่าจอง: แสดงทั้งตอนแจ้งเตือนก่อนจองและหน้า QR */
export function BookingTerms({ amount, resale }: { amount: number; resale: boolean }) {
  return (
    <div className="bterms">
      <div className="hl"><b>ค่าจอง {baht(amount)} บาท ใช้ลด{resale ? 'ค่าสัญญา' : 'ค่าห้อง'}ได้</b><span>แจ้งรหัสการจองกับเจ้าของหอตอนชำระ{resale ? 'ค่าสัญญา' : 'ค่าห้อง'}</span></div>
      <ul>
        <li>ห้องเต็มหรือเกิดข้อผิดพลาด <b>คืนเงินเต็มจำนวน</b></li>
        <li>ไม่พอใจ ขอคืนเงินได้ที่หน้าขอความช่วยเหลือ</li>
        <li>ชำระแล้ว ห้องขึ้น &quot;ติดจอง&quot; และเห็นเบอร์/LINE ของเจ้าของโพสต์ทันที</li>
      </ul>
    </div>
  );
}

function useLeft(until: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return Math.max(0, +new Date(until) - now);
}
const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

type Props = { requestId: number; amount: number; deadline: string; uid: string; resale: boolean; pending?: boolean };

/**
 * หน้าชำระค่าจอง: QR พร้อมเพย์ยอดที่ล็อกไว้ → แนบสลิป → ระบบตรวจกับ SlipOK
 * ผ่าน = จองสำเร็จทันที · ตรวจอัตโนมัติไม่ได้ = ส่งให้ทีมงานตรวจ · ยอดจริงฐานข้อมูลเป็นคนคิด หน้าเว็บแค่แสดง
 */
export default function BookingPay({ requestId, amount, deadline, uid, resale, pending }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const ref = `HS${requestId}`;
  const left = useLeft(deadline);
  const [slip, setSlip] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);

  if (pending || sent) return (
    <div className="alert lock-a"><b>ได้รับสลิปแล้ว ทีมงานกำลังตรวจ</b><br />ห้องยังล็อกไว้ให้คุณ ตรวจเสร็จแล้วระบบจะยืนยันการจองให้เอง</div>
  );

  const send = async () => {
    if (!slip) return setErr('ยังไม่ได้แนบสลิป');
    setErr(''); setBusy(true);
    try {
      const ext = (slip.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `${uid}/booking-${requestId}-${Date.now()}.${ext}`;
      const up = await sb.storage.from('slips').upload(path, slip, { contentType: slip.type });
      if (up.error) throw up.error;

      const { data, error } = await sb.functions.invoke('slip', { body: { request_id: requestId, slip_path: path } });
      if (error) {
        // ระบบตรวจสลิปตอบกลับมาว่าไม่ผ่าน → แสดงเหตุผล
        if (error instanceof FunctionsHttpError) {
          const body = await error.context.json().catch(() => null) as { error?: string } | null;
          if (body?.error) throw new Error(body.error);
        }
        // ระบบตรวจสลิปยังไม่พร้อม (ยังไม่ได้ติดตั้ง / ล่ม) → ส่งให้ทีมงานตรวจเอง
        const { error: e2 } = await sb.rpc('submit_payment', { p_kind: 'booking_fee', p_target: requestId, p_slip_path: path, p_ref: ref });
        if (e2) throw e2;
        setSent(true);
      } else if ((data as { status?: string })?.status === 'pending') {
        setSent(true);
      }
      router.refresh();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="box paybox" style={{ marginTop: 8 }}>
      <h3 style={{ margin: 0 }}>ชำระค่าจอง</h3>
      <div className="amt">{baht(amount)} บาท</div>
      <p className="note" style={{ textAlign: 'center', marginTop: 0 }}>3% ของ{resale ? 'มูลค่าสัญญา' : 'ค่าห้องต่อเดือน'} · ยอดล็อกไว้แล้ว</p>
      {left > 0
        ? <div className="alert lock-a" style={{ textAlign: 'center' }}>ล็อกห้องไว้ให้คุณ ชำระภายใน <b>{mmss(left)}</b> นาที<br /><span className="note">ถึง {fmtTime(deadline)}</span></div>
        : <div className="alert red" style={{ textAlign: 'center' }}>หมดเวลาล็อกห้องแล้ว ถ้าโอนไปแล้วแนบสลิปได้เลย ห้องยังว่างระบบจะจองให้ ถ้าไม่ว่างคืนเงินเต็มจำนวน</div>}
      <PromptPayQR amount={amount} />
      <p className="note" style={{ textAlign: 'center' }}>
        {PROMPTPAY ? <>สแกน QR หรือโอนพร้อมเพย์ <b style={{ color: 'var(--ink)' }}>{PROMPTPAY}</b> (หอชัวร์)</> : 'เลขพร้อมเพย์ของเว็บจะแสดงที่นี่ (ยังไม่ได้ตั้งค่า)'}
        <br />โอนยอด <b style={{ color: 'var(--ink)' }}>{baht(amount)} บาท</b> พอดี ไม่ปัดเศษ
      </p>
      <BookingTerms amount={amount} resale={resale} />
      <label htmlFor={`slip-${requestId}`}>โอนแล้วแนบสลิปตรงนี้</label>
      <input id={`slip-${requestId}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { setSlip(e.target.files?.[0] ?? null); setErr(''); }} />
      <p className="note">ระบบตรวจสลิปอัตโนมัติ (SlipOK) ใช้สลิปตัวจริงจากแอปธนาคารที่เห็น QR ครบ</p>
      {err && <div className="err">{err}</div>}
      <button className="btn" style={{ width: '100%', marginTop: 10 }} disabled={busy || !slip} onClick={send}>
        {busy ? 'กำลังตรวจสลิป...' : 'ชำระเสร็จสิ้น · ส่งสลิป'}
      </button>
    </div>
  );
}
