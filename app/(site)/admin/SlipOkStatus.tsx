'use client';

import { useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { baht, errText } from '@/lib/db';
import { fmtDateL } from '@/lib/i18n';

/** คำตอบจาก Edge Function "slip" แบบ action = status (ดู supabase/functions/slip) */
type Status = { promptpay: string; account: boolean } & (
  | { state: 'ok'; quota: number; special: number; over: number; endDate: string | null }
  | { state: 'missing'; missing: string[] }
  | { state: 'setup' | 'down'; why: string }
);

const digits = (x: string | undefined) => (x ?? '').replace(/\D/g, '');
const MANUAL = 'ระหว่างนี้ทุกสลิปจะมารอทีมงานตรวจที่หน้านี้';

/** ตรวจว่ารหัส SlipOK ใช้ได้ไหมและเหลือโควตาเท่าไร โดยไม่ต้องส่งสลิปจริง (ไม่กินโควตา) */
export default function SlipOkStatus() {
  const [st, setSt] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const check = async () => {
    setBusy(true); setErr(''); setSt(null);
    const { data, error } = await createClient().functions.invoke<Status>('slip', { body: { action: 'status' } });
    if (data?.state) setSt(data);
    else if (error instanceof FunctionsHttpError) setErr((await error.context.json().catch(() => null))?.error ?? 'ระบบตรวจสลิปขัดข้อง ลองใหม่อีกครั้ง');
    else setErr(error ? errText(error) : 'ระบบตรวจสลิปยังไม่ใช่เวอร์ชันล่าสุด');
    setBusy(false);
  };
  const shown = digits(process.env.NEXT_PUBLIC_PROMPTPAY_ID);
  return (
    <div className="box adm">
      <h2>ระบบตรวจสลิปอัตโนมัติ (SlipOK)</h2>
      <p className="note" style={{ marginTop: -6 }}>สลิปที่ถูกต้องระบบยืนยันการจองให้ทันที · ใบที่ระบบตัดสินเองไม่ได้จะมาอยู่ด้านล่างให้ทีมงานตรวจ</p>
      <button className="btn sec" disabled={busy} onClick={check}>{busy ? 'กำลังตรวจ...' : 'ตรวจการเชื่อมต่อ SlipOK'}</button>
      {err && <div className="err">{err}</div>}
      {st?.state === 'ok' && (
        <div className="alert ok" role="status">
          <b>เชื่อมต่อ SlipOK ได้แล้ว</b><br />
          เหลือโควตา {baht(st.quota + st.special)} สลิป{st.endDate && ` · แพ็กเกจหมดอายุ ${fmtDateL('th', st.endDate)}`}
        </div>
      )}
      {st?.state === 'ok' && st.quota + st.special <= 0 && (
        <div className="alert">โควตาในแพ็กเกจหมดแล้ว{st.over > 0 && ` (ใช้เกินไป ${baht(st.over)} สลิป)`} · SlipOK อาจคิดเงินส่วนที่เกินหรือหยุดตรวจ ต่อแพ็กเกจได้ใน LINE ของ SlipOK</div>
      )}
      {st?.state === 'missing' && (
        <div className="alert red" role="alert">
          <b>ยังไม่ได้ใส่รหัส SlipOK</b><br />
          เปิด Supabase → Edge Functions → Secrets แล้วเพิ่ม {st.missing.join(' และ ')} · {MANUAL}
        </div>
      )}
      {(st?.state === 'setup' || st?.state === 'down') && <div className="alert red" role="alert"><b>{st.why}</b><br />{MANUAL}</div>}
      {st && (digits(st.promptpay) === shown
        ? <p className="note">บัญชีรับเงินที่ใช้เทียบกับสลิป: พร้อมเพย์ {st.promptpay} ตรงกับหน้าชำระเงิน{st.account && ' · ใส่เลขบัญชีธนาคารไว้ด้วยแล้ว'}</p>
        : <div className="alert red" role="alert"><b>เลขพร้อมเพย์ไม่ตรงกัน</b><br />หน้าชำระเงินแสดง {shown || '(ยังไม่ได้ตั้งค่า)'} แต่ระบบตรวจสลิปเทียบกับ {st.promptpay} · สลิปที่ถูกต้องจะไม่ผ่าน แก้ค่า PROMPTPAY_ID ใน Secrets ให้ตรงกับหน้าชำระเงิน</div>)}
    </div>
  );
}
