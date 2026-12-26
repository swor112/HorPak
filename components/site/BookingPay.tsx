'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { refreshListings } from '@/lib/refresh-cache';
import { baht, errText } from '@/lib/db';
import type { SlipState } from '@/lib/bookings';
import { fmtTimeL } from '@/lib/i18n';
import { useT } from './LangProvider';
import { NotImageError, cleanSlip } from '@/lib/image';
import PromptPayQR from './PromptPayQR';

const PROMPTPAY = process.env.NEXT_PUBLIC_PROMPTPAY_ID;

/**
 * กล่องเตือนระยะเวลาการจอง: ขอคืนค่าจองได้ภายใน holdH ชม. หลังจองสำเร็จ (ชำระค่าจอง)
 * เลยกำหนด = ตกลงเช่า ขอคืนไม่ได้ ยกเว้นห้องเต็ม/ไม่ว่าง หรือเจ้าของยกเลิกการจอง (ตรงกับ open_dispute)
 */
export function RefundWindowNotice({ holdH, house = false }: { holdH: number; house?: boolean }) {
  const { t } = useT();
  const u = house ? t('บ้าน', 'house') : t('ห้อง', 'room');
  return (
    <div className="alert red refund-win" role="note">
      <b>{t(`ระยะเวลาการจอง ${holdH} ชั่วโมง`, `Booking period: ${holdH} hours`)}</b>
      <ul>
        <li>{t(`นับจากเวลาที่จองสำเร็จ (ชำระค่าจองแล้ว ${u}ขึ้น "ติดจอง")`, `Counted from when your booking succeeds (fee paid, the ${u} shows "Reserved")`)}</li>
        <li>{t(`ขอคืนเงินได้ภายใน ${holdH} ชม. นี้เท่านั้น · `, `Refunds can only be requested within these ${holdH} h. `)}<b>{t('เกินเวลาแล้วขอคืนเงินไม่ได้', 'After that, no refund.')}</b>{t(` ระบบถือว่าตกลงเช่าและเปลี่ยน${u}เป็น "เต็ม"`, ` We treat it as accepted and mark the ${u} "Taken".`)}</li>
        <li>{t(`ยกเว้น: ${u}เต็มหรือไม่ว่างแล้ว หรือเจ้าของยกเลิกการจอง → ขอคืนเงินเต็มจำนวนได้ภายใน 60 วัน`, `Except: the ${u} was taken or unavailable, or the owner cancelled your booking → full refund within 60 days`)}</li>
        <li>{t(`รับสายหรือตอบ LINE เจ้าของภายใน ${holdH} ชม. · ถ้าเจ้าของติดต่อคุณไม่ได้เลยและคุณไม่ได้ขอคืนเงิน ค่าจองจะมอบให้เจ้าของเป็นค่าเสียเวลา`, `Answer the owner's call or LINE within ${holdH} h. If they can't reach you at all and you haven't requested a refund, the fee goes to the owner for their time`)}</li>
        <li>{t('ขอคืนเงิน: กดปุ่ม "ขอคืนเงิน / แจ้งปัญหา" ที่หน้าการจองของฉันด้วยตัวเอง', 'To get a refund, tap "Request refund / report a problem" on My bookings yourself')}</li>
      </ul>
    </div>
  );
}

/** ข้อความกำกับค่าจอง: แสดงทั้งตอนแจ้งเตือนก่อนจองและหน้า QR */
export function BookingTerms({ amount, resale, house = false }: { amount: number; resale: boolean; house?: boolean }) {
  const { t } = useT();
  const what = resale ? t('ค่าสัญญา', 'lease price') : house ? t('ค่าเช่า', 'rent') : t('ค่าห้อง', 'rent');
  return (
    <div className="bterms">
      <div className="hl"><b>{t(`ค่าจอง ${baht(amount)} บาท ใช้ลด${what}ได้`, `The ฿${baht(amount)} booking fee is deducted from your ${what}`)}</b><span>{t(`แจ้งรหัสการจองกับเจ้าของหอตอนชำระ${what}`, `Show your booking code to the owner when you pay the ${what}`)}</span></div>
      <ul>
        <li>{house ? t('บ้านมีผู้เช่าแล้วหรือเกิดข้อผิดพลาด', 'House taken or something went wrong:') : t('ห้องเต็มหรือเกิดข้อผิดพลาด', 'Room taken or something went wrong:')} <b>{t('คืนเงินเต็มจำนวน', 'full refund')}</b></li>
        {!resale && <li>{t('ค่าจองคิดจากเงินประกัน', 'The fee is based on the deposit')}</li>}
        <li>{t('ขอคืนเงิน: กดปุ่ม "ขอคืนเงิน" เองที่หน้าการจองของฉัน ภายในเวลาติดจองหลังชำระ เลยกำหนดถือว่าตกลงเช่า', 'Refunds: tap "Request refund" on My bookings within the reservation window after paying; after that the booking counts as accepted')}</li>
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

type Props = {
  requestId: number; amount: number; deadline: string; uid: string; resale: boolean; house?: boolean; holdH?: number;
  /** สลิปที่เคยส่งของการจองนี้: รอผลอยู่ / ไม่ผ่านเพราะอะไร */
  slip?: SlipState | null;
  /** หมดเวลาล็อกห้องแล้ว: มีแค่ช่องแนบสลิปสำหรับคนที่โอนไปแล้ว ไม่มี QR ให้โอนใหม่ */
  late?: boolean;
};

/**
 * หน้าชำระค่าจอง: QR พร้อมเพย์ยอดที่ล็อกไว้ → แนบสลิป → ระบบตรวจกับ SlipOK
 * ผ่าน = จองสำเร็จทันที · ธนาคารส่งข้อมูลช้า = ระบบตรวจซ้ำเองแล้วหน้านี้โหลดผลให้ · ตัดสินเองไม่ได้ = ทีมงานตรวจ
 * ยอดจริงฐานข้อมูลเป็นคนคิด หน้าเว็บแค่แสดง
 */
export default function BookingPay({ requestId, amount, deadline, uid, resale, house = false, slip: prev, late = false, holdH = 72 }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const ref = `HS${requestId}`;
  const u = house ? t('บ้าน', 'house') : t('ห้อง', 'room');
  const left = useLeft(deadline);
  const [slip, setSlip] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // เพิ่งส่งสลิปในหน้านี้ ใช้จนกว่าหน้าจะโหลดสถานะใหม่จากฐานข้อมูล (seen ไม่ใช่ตัวเดิมแล้ว) ไม่งั้นสลิปที่ทีมงานไม่ให้ผ่านจะยังขึ้นว่ากำลังตรวจ
  const [sent, setSent] = useState<NonNullable<SlipState['pending']> & { seen: Props['slip'] } | null>(null);
  const waiting = prev?.pending ?? (sent?.seen === prev ? sent : null);
  // หมดเวลาระหว่างเปิดหน้านี้ค้างไว้ก็นับเป็นส่งช้า: ห้องอาจถูกคนอื่นจองแล้ว ต้องไม่เห็น QR ให้โอน
  const over = late || left <= 0;
  // ปุ่มข้ามการชำระสำหรับทดสอบ: ฐานข้อมูลตัดสินว่าบัญชีนี้อยู่ใน allowlist ไหม (ไม่มีอีเมล/ไอดีในโค้ด)
  // error หรือยังไม่มีฟังก์ชัน → ไม่แสดงปุ่ม · ฐานข้อมูลตรวจสิทธิ์ซ้ำใน test_skip_payment อยู่แล้ว
  const [tester, setTester] = useState(false);
  useEffect(() => {
    if (late) return;
    let on = true;
    sb.rpc('is_payment_tester').then(({ data, error }) => { if (on) setTester(!error && data === true); }, () => {});
    return () => { on = false; };
  }, [sb, late]);
  // ระบบตรวจซ้ำเสร็จภายใน ~1 นาทีหลังเวลานัด → โหลดผลให้เอง
  const recheckAt = waiting?.recheckAt ?? null;
  useEffect(() => {
    if (!recheckAt) return;
    const id = setTimeout(() => router.refresh(), Math.max(30_000, Date.parse(recheckAt) - Date.now() + 75_000));
    return () => clearTimeout(id);
  }, [recheckAt, router]);

  if (waiting) {
    const at = recheckAt && fmtTimeL(lang, recheckAt);
    // ส่งสลิปทันเวลา = ห้องล็อกไว้จนรู้ผล แม้เวลาชำระหมดไปแล้ว (ตรงกับ expire_due ในฐานข้อมูล)
    const held = !late && Date.parse(waiting.sentAt) <= Date.parse(deadline);
    return (
      <div className="alert lock-a" role="status">
        <b>{at ? t('ได้รับสลิปแล้ว รอข้อมูลจากธนาคาร', 'Slip received, waiting for the bank') : t('ได้รับสลิปแล้ว ทีมงานกำลังตรวจ', 'Slip received, our team is checking it')}</b><br />
        {at && <>{t(`ระบบจะตรวจให้อีกครั้งเองประมาณ ${at} ไม่ต้องโอนหรือส่งสลิปซ้ำ`, `We will check again automatically around ${at}. Do not pay or send the slip again.`)}<br /></>}
        {held
          ? t(`${u}ยังล็อกไว้ให้คุณ ตรวจเสร็จแล้วระบบจะยืนยันการจองให้เอง`, `The ${u} stays held for you. Your booking is confirmed automatically once checked.`)
          : t(`หมดเวลาล็อก${u}แล้ว ถ้าสลิปผ่านและ${u}ยังว่าง ระบบจะจองให้ ถ้าไม่ว่างกดขอคืนเงินเต็มจำนวนได้`, `The hold has expired. If the slip passes and the ${u} is still free we book it for you, otherwise you can request a full refund.`)}
      </div>
    );
  }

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

      const sentAt = new Date().toISOString();
      const { data, error } = await sb.functions.invoke('slip', { body: { request_id: requestId, slip_path: path } });
      if (error) {
        // ระบบตรวจสลิปตอบกลับมาว่าไม่ผ่าน → แสดงเหตุผล
        if (error instanceof FunctionsHttpError) {
          const body = await error.context.json().catch(() => null) as { error?: string } | null;
          if (body?.error) throw new Error(body.error);
        }
        // ระบบตรวจสลิปยังไม่พร้อม (ยังไม่ได้ติดตั้ง / ล่ม) → ส่งให้ทีมงานตรวจเอง
        const { error: e2 } = await sb.rpc('submit_payment', { p_kind: 'booking_fee', p_target: requestId, p_slip_path: path, p_ref: ref });
        if (e2) { router.refresh(); throw e2; } // ระบบอาจตรวจผ่านไปแล้วแต่คำตอบหายกลางทาง → โหลดสถานะจริง
        setSent({ sentAt, recheckAt: null, seen: prev });
      } else {
        const res = data as { status?: string; recheck_at?: string | null } | null;
        if (res?.status === 'pending') setSent({ sentAt, recheckAt: res.recheck_at ?? null, seen: prev });
      }
      void refreshListings().catch(() => {}).finally(() => router.refresh());
    } catch (e) {
      setErr(errText(e, lang));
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
      setErr(errText(e, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="box paybox" style={{ marginTop: 8 }}>
      {prev?.rejected && (
        <div className="alert red" role="alert">
          <b>{t('สลิปใบก่อนไม่ผ่านการตรวจ', 'Your last slip was not accepted')}</b><br />{t('เหตุผล', 'Reason')}: {prev.rejected}<br />
          {t('แนบสลิปที่ถูกต้องใหม่ได้ด้านล่าง · ถ้าโอนเงินไปแล้วจริง อย่าโอนซ้ำ', 'Attach the correct slip below. If you really paid, do not pay again:')} <Link href="/support">{t('แจ้งทีมงาน', 'contact our team')}</Link> ({t('รหัส', 'code')} {ref})
        </div>
      )}
      {over ? (
        <div className="alert red">{t(`หมดเวลาล็อก${u}แล้ว อย่าโอนใหม่ · ถ้าโอน ${baht(amount)} บาทไปแล้ว แนบสลิปได้เลย ${u}ยังว่างระบบจะจองให้ ถ้าไม่ว่างกดขอคืนเงินเต็มจำนวนได้`,
          `The hold has expired, so do not pay now. If you already paid ฿${baht(amount)}, attach your slip: we book the ${u} if it is still free, otherwise you can request a full refund.`)}</div>
      ) : <>
        <h3 style={{ margin: 0 }}>{t('ชำระค่าจอง', 'Pay booking fee')}</h3>
        <div className="amt">{t(`${baht(amount)} บาท`, `฿${baht(amount)}`)}</div>
        <p className="note" style={{ textAlign: 'center', marginTop: 0 }}>{resale ? t('คิดจากมูลค่าสัญญา', 'Based on the lease price') : t('คิดจากเงินประกัน', 'Based on the deposit')} · {t('ยอดล็อกไว้แล้ว', 'amount locked')}</p>
        <div className="alert lock-a" style={{ textAlign: 'center' }}>{t(`ล็อก${u}ไว้ให้คุณ ชำระภายใน`, `${house ? 'House' : 'Room'} held for you. Pay within`)} <b suppressHydrationWarning>{mmss(left)}</b> {t('นาที', 'min')}<br /><span className="note">{t('ถึง', 'until')} {fmtTimeL(lang, deadline)}</span></div>
        <PromptPayQR amount={amount} />
        <p className="note" style={{ textAlign: 'center' }}>
          {PROMPTPAY ? <>{t('สแกน QR หรือโอนพร้อมเพย์', 'Scan the QR or transfer via PromptPay')} <b style={{ color: 'var(--ink)' }}>{PROMPTPAY}</b> (HorSure)</> : t('เลขพร้อมเพย์ของเว็บจะแสดงที่นี่ (ยังไม่ได้ตั้งค่า)', 'Our PromptPay number will appear here (not set yet)')}
          <br />{t('โอนยอด', 'Transfer exactly')} <b style={{ color: 'var(--ink)' }}>{t(`${baht(amount)} บาท`, `฿${baht(amount)}`)}</b> {t('พอดี ไม่ปัดเศษ', 'with no rounding')}
        </p>
        <BookingTerms amount={amount} resale={resale} house={house} />
        <RefundWindowNotice holdH={holdH} house={house} />
      </>}
      <label htmlFor={`slip-${requestId}`}>{t('โอนแล้วแนบสลิปตรงนี้', 'After paying, attach your slip here')}</label>
      <input id={`slip-${requestId}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { setSlip(e.target.files?.[0] ?? null); setErr(''); }} />
      <p className="note">{t('ระบบตรวจสลิปอัตโนมัติ (SlipOK) ใช้สลิปตัวจริงจากแอปธนาคารที่เห็น QR ครบ', 'Slips are checked automatically (SlipOK). Use the original slip from your banking app with the full QR visible.')}</p>
      {err && <div className="err">{err}</div>}
      <button className="btn" style={{ width: '100%', marginTop: 10 }} disabled={busy || !slip} onClick={send}>
        {busy ? t('กำลังตรวจสลิป...', 'Checking slip...') : t('ชำระเสร็จสิ้น · ส่งสลิป', 'Done paying · send slip')}
      </button>
      {tester && !over && (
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
