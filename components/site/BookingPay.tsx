'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { refreshListings } from '@/lib/refresh-cache';
import { baht, errText } from '@/lib/db';
import { fmtTimeL } from '@/lib/i18n';
import { useT } from './LangProvider';
import { NotImageError, cleanSlip } from '@/lib/image';
import PromptPayQR from './PromptPayQR';
import type { T } from '@/lib/i18n';

const PROMPTPAY = process.env.NEXT_PUBLIC_PROMPTPAY_ID;

type Basis = { resale: boolean; house?: boolean; deposit?: number };
/** ไม่ได้ส่ง deposit มา = ถือว่ามีเงินประกัน (caller จริงทุกจุดส่ง deposit ของห้องที่จอง) */
const hasDeposit = (deposit?: number) => deposit === undefined || deposit > 0;
/**
 * คำอธิบายฐานค่าจองแบบสั้น (ต้องตรงกับ bookingBase ใน lib/fees.ts):
 * หอ/บ้าน = เงินประกัน (ไม่มีประกันใช้ค่าห้อง/ค่าเช่าต่อเดือน) · ขายต่อ = ราคาขายต่อสัญญา
 */
export const basisText = (t: T, { resale, house = false, deposit }: Basis) =>
  resale ? t('ของราคาขายต่อสัญญา', 'of the resale price')
    : !hasDeposit(deposit) ? (house ? t('ของค่าเช่า/เดือน', 'of the monthly rent') : t('ของค่าห้อง/เดือน', 'of the monthly rent'))
    : house ? t('ของเงินประกันบ้าน', 'of the house deposit') : t('ของเงินประกัน', 'of the deposit');

/** ข้อความกำกับค่าจอง: แสดงทั้งตอนแจ้งเตือนก่อนจองและหน้า QR */
export function BookingTerms({ amount, resale, house = false, deposit }: { amount: number } & Basis) {
  const { t } = useT();
  const dep = hasDeposit(deposit);
  const what = resale ? t('ค่าสัญญา', 'lease price') : house ? t('ค่าเช่า', 'rent') : t('ค่าห้อง', 'rent');
  return (
    <div className="bterms">
      <div className="hl"><b>{t(`ค่าจอง ${baht(amount)} บาท ใช้ลด${what}ได้`, `The ฿${baht(amount)} booking fee is deducted from your ${what}`)}</b><span>{t(`แจ้งรหัสการจองกับเจ้าของหอตอนชำระ${what}`, `Show your booking code to the owner when you pay the ${what}`)}</span></div>
      <ul>
        <li>{house ? t('บ้านมีผู้เช่าแล้วหรือเกิดข้อผิดพลาด', 'House taken or something went wrong:') : t('ห้องเต็มหรือเกิดข้อผิดพลาด', 'Room taken or something went wrong:')} <b>{t('คืนเงินเต็มจำนวน', 'full refund')}</b></li>
        <li>{resale ? t('ขายต่อสัญญาคิดค่าจองจากราคาขายต่อสัญญา', 'For lease resales, the fee is based on the resale price')
          : house ? (dep ? t('บ้านเช่าคิดค่าจองจากเงินประกันบ้าน (ไม่รวมค่าเช่าเดือนแรก)', 'For houses, the fee is based on the house deposit (not the first month\'s rent)') : t('บ้านหลังนี้ไม่เก็บเงินประกัน จึงคิดค่าจองจากค่าเช่า/เดือน', 'This house has no deposit, so the fee is based on the monthly rent'))
          : dep ? t('คิดค่าจองจากเงินประกันห้อง (ห้องที่ไม่มีเงินประกันคิดจากค่าห้อง/เดือน)', 'The fee is based on the room deposit (rooms with no deposit use the monthly rent)') : t('ห้องนี้ไม่เก็บเงินประกัน จึงคิดค่าจองจากค่าห้อง/เดือน', 'This room has no deposit, so the fee is based on the monthly rent')}</li>
        <li>{t('ไม่พอใจ ขอคืนเงินได้ที่หน้าขอความช่วยเหลือ', 'Not satisfied? Request a refund on the help page')}</li>
        <li>{house ? t('ชำระแล้ว บ้านขึ้น "ติดจอง" และเห็นเบอร์/LINE ของเจ้าของโพสต์ทันที', 'Once paid, the house shows "Reserved" and you see the poster\'s phone/LINE right away') : t('ชำระแล้ว ห้องขึ้น "ติดจอง" และเห็นเบอร์/LINE ของเจ้าของโพสต์ทันที', 'Once paid, the room shows "Reserved" and you see the poster\'s phone/LINE right away')}</li>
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

/** ratePct = pct(s.booking_rate) · deposit = เงินประกันของห้องที่จอง (ใช้เลือกคำอธิบายฐานค่าจอง) */
type Props = { requestId: number; amount: number; deadline: string; uid: string; resale: boolean; house?: boolean; pending?: boolean; ratePct?: number; deposit?: number };

/**
 * หน้าชำระค่าจอง: QR พร้อมเพย์ยอดที่ล็อกไว้ → แนบสลิป → ระบบตรวจกับ SlipOK
 * ผ่าน = จองสำเร็จทันที · ตรวจอัตโนมัติไม่ได้ = ส่งให้ทีมงานตรวจ · ยอดจริงฐานข้อมูลเป็นคนคิด หน้าเว็บแค่แสดง
 */
export default function BookingPay({ requestId, amount, deadline, uid, resale, house = false, pending, ratePct, deposit }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const ref = `HS${requestId}`;
  const left = useLeft(deadline);
  const [slip, setSlip] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  // ปุ่มข้ามการชำระสำหรับทดสอบ: ฐานข้อมูลตัดสินว่าบัญชีนี้อยู่ใน allowlist ไหม (ไม่มีอีเมล/ไอดีในโค้ด)
  // error หรือยังไม่มีฟังก์ชัน → ไม่แสดงปุ่ม · ฐานข้อมูลตรวจสิทธิ์ซ้ำใน test_skip_payment อยู่แล้ว
  const [tester, setTester] = useState(false);
  useEffect(() => {
    let on = true;
    sb.rpc('is_payment_tester').then(({ data, error }) => { if (on) setTester(!error && data === true); }, () => {});
    return () => { on = false; };
  }, [sb]);

  if (pending || sent) return (
    <div className="alert lock-a"><b>{t('ได้รับสลิปแล้ว ทีมงานกำลังตรวจ', 'Slip received, our team is checking it')}</b><br />{house ? t('บ้านยังล็อกไว้ให้คุณ ตรวจเสร็จแล้วระบบจะยืนยันการจองให้เอง', 'The house stays held for you. Your booking is confirmed automatically once checked.') : t('ห้องยังล็อกไว้ให้คุณ ตรวจเสร็จแล้วระบบจะยืนยันการจองให้เอง', 'The room stays held for you. Your booking is confirmed automatically once checked.')}</div>
  );

  const send = async () => {
    if (!slip) return setErr(t('ยังไม่ได้แนบสลิป', 'Please attach your slip'));
    setErr(''); setBusy(true);
    try {
      // ตรวจว่าเป็นรูปจริงและวาดใหม่เป็น JPEG ก่อนส่ง
      let file: File;
      try { file = await cleanSlip(slip); } catch (e) {
        setBusy(false);
        return setErr(e instanceof NotImageError ? t('ไฟล์นี้ไม่ใช่รูปภาพ แนบรูปสลิป (JPG, PNG หรือ WebP)', 'This file is not an image. Attach a slip photo (JPG, PNG or WebP).') : t('อ่านรูปสลิปนี้ไม่ได้ ลองแคปหน้าจอสลิปใหม่', 'Could not read this slip. Try a new screenshot.'));
      }
      const path = `${uid}/booking-${requestId}-${Date.now()}.jpg`;
      const up = await sb.storage.from('slips').upload(path, file, { contentType: 'image/jpeg' });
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
      void refreshListings().catch(() => {}).finally(() => router.refresh());
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    if (!window.confirm(t('โหมดทดสอบ: ข้ามการชำระแล้วยืนยันการจองนี้ทันทีโดยไม่โอนเงิน?', 'Test mode: skip payment and confirm this booking now without paying?'))) return;
    setErr(''); setBusy(true);
    try {
      const { error } = await sb.rpc('test_skip_payment', { p_request_id: requestId });
      if (error) throw error;
      void refreshListings().catch(() => {}).finally(() => router.refresh());
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="box paybox" style={{ marginTop: 8 }}>
      <h3 style={{ margin: 0 }}>{t('ชำระค่าจอง', 'Pay booking fee')}</h3>
      <div className="amt">{t(`${baht(amount)} บาท`, `฿${baht(amount)}`)}</div>
      <p className="note" style={{ textAlign: 'center', marginTop: 0 }}>{ratePct !== undefined && `${ratePct}% `}{basisText(t, { resale, house, deposit })} · {t('ยอดล็อกไว้แล้ว', 'amount locked')}</p>
      {left > 0
        ? <div className="alert lock-a" style={{ textAlign: 'center' }}>{house ? t('ล็อกบ้านไว้ให้คุณ ชำระภายใน', 'House held for you. Pay within') : t('ล็อกห้องไว้ให้คุณ ชำระภายใน', 'Room held for you. Pay within')} <b>{mmss(left)}</b> {t('นาที', 'min')}<br /><span className="note">{t('ถึง', 'until')} {fmtTimeL(lang, deadline)}</span></div>
        : <div className="alert red" style={{ textAlign: 'center' }}>{house ? t('หมดเวลาล็อกบ้านแล้ว ถ้าโอนไปแล้วแนบสลิปได้เลย บ้านยังว่างระบบจะจองให้ ถ้าไม่ว่างคืนเงินเต็มจำนวน', 'The hold has expired. If you already paid, attach your slip: we book the house if it is still free, otherwise you get a full refund.') : t('หมดเวลาล็อกห้องแล้ว ถ้าโอนไปแล้วแนบสลิปได้เลย ห้องยังว่างระบบจะจองให้ ถ้าไม่ว่างคืนเงินเต็มจำนวน', 'The hold has expired. If you already paid, attach your slip: we book the room if it is still free, otherwise you get a full refund.')}</div>}
      <PromptPayQR amount={amount} />
      <p className="note" style={{ textAlign: 'center' }}>
        {PROMPTPAY ? <>{t('สแกน QR หรือโอนพร้อมเพย์', 'Scan the QR or transfer via PromptPay')} <b style={{ color: 'var(--ink)' }}>{PROMPTPAY}</b> ({t('หอชัวร์', 'HorSure')})</> : t('เลขพร้อมเพย์ของเว็บจะแสดงที่นี่ (ยังไม่ได้ตั้งค่า)', 'Our PromptPay number will appear here (not set yet)')}
        <br />{t('โอนยอด', 'Transfer exactly')} <b style={{ color: 'var(--ink)' }}>{t(`${baht(amount)} บาท`, `฿${baht(amount)}`)}</b> {t('พอดี ไม่ปัดเศษ', 'with no rounding')}
      </p>
      <BookingTerms amount={amount} resale={resale} house={house} deposit={deposit} />
      <label htmlFor={`slip-${requestId}`}>{t('โอนแล้วแนบสลิปตรงนี้', 'After paying, attach your slip here')}</label>
      <input id={`slip-${requestId}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { setSlip(e.target.files?.[0] ?? null); setErr(''); }} />
      <p className="note">{t('ระบบตรวจสลิปอัตโนมัติ (SlipOK) ใช้สลิปตัวจริงจากแอปธนาคารที่เห็น QR ครบ', 'Slips are checked automatically (SlipOK). Use the original slip from your banking app with the full QR visible.')}</p>
      {err && <div className="err">{err}</div>}
      <button className="btn" style={{ width: '100%', marginTop: 10 }} disabled={busy || !slip} onClick={send}>
        {busy ? t('กำลังตรวจสลิป...', 'Checking slip...') : t('ชำระเสร็จสิ้น · ส่งสลิป', 'Done paying · send slip')}
      </button>
      {tester && (
        <div role="note" style={{ marginTop: 12, padding: 10, border: '1.5px dashed var(--warn)', borderRadius: 12, background: 'var(--warnbg)' }}>
          <p className="note" style={{ margin: '0 0 6px', color: 'var(--warn)' }}><b>{t('โหมดทดสอบ', 'Test mode')}</b> · {t('เห็นปุ่มนี้เฉพาะบัญชีทดสอบ ใช้ทดสอบระบบโดยไม่ต้องโอนเงินจริง', 'Only test accounts see this. Use it to test the flow without a real transfer.')}</p>
          <button type="button" className="btn sec" style={{ width: '100%', minHeight: 44, color: 'var(--warn)', borderColor: 'var(--warn)' }} disabled={busy} onClick={skip}>
            {busy ? t('กำลังดำเนินการ...', 'Working...') : t('ข้ามการชำระ (ทดสอบ)', 'Skip payment (test)')}
          </button>
        </div>
      )}
    </div>
  );
}
