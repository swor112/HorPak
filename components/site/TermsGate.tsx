'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { ADULT_AGE, MIN_AGE, ageOf, daysInMonth, todayTH } from '@/lib/age';
import SignOutButton from './SignOutButton';
import { useT } from './LangProvider';

const MONTHS_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * หน้าต่างบังคับครั้งแรกที่บัญชีเข้าใช้: วันเกิด + ยอมรับเงื่อนไข · ไม่ถึง 20 ปี ต้องติ๊กว่าผู้ปกครองยินยอมแล้ว
 * ปิดเองไม่ได้ ทำได้แค่ยอมรับหรือออกจากระบบ · หน้าเงื่อนไข/นโยบายยังเปิดอ่านได้
 */
export default function TermsGate() {
  const path = usePathname();
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const box = useRef<HTMLDivElement>(null);
  const [d, setD] = useState(0);
  const [m, setM] = useState(0);
  const [y, setY] = useState(0);
  const [guardian, setGuardian] = useState(false);
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const reading = path === '/terms' || path === '/privacy';
  const show = !done && !reading;

  useEffect(() => {
    if (!show) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.focus();
    return () => { document.body.style.overflow = old; };
  }, [show]);
  if (!show) return null;

  const year = todayTH()[0];
  const maxDay = m ? daysInMonth(y || 2000, m) : 31;
  const age = ageOf(y, m, d);
  const tooYoung = age !== null && age < MIN_AGE;
  const minor = age !== null && age < ADULT_AGE && !tooYoung;
  const pick = (set: (n: number) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(Number(e.target.value)); setGuardian(false); setErr(''); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (age === null) return setErr(t('เลือกวัน เดือน ปีเกิดให้ครบและถูกต้อง', 'Choose your full, correct date of birth'));
    if (tooYoung) return;
    if (minor && !guardian) return setErr(t('ติ๊กยืนยันว่าได้รับความยินยอมจากผู้ปกครองแล้ว', 'Tick to confirm you have your guardian\'s consent'));
    if (!accept) return setErr(t('ติ๊กยอมรับเงื่อนไขการใช้งาน', 'Tick to accept the Terms of use'));
    setBusy(true); setErr('');
    const p = (n: number) => String(n).padStart(2, '0');
    const { error } = await sb.rpc('accept_terms', { p_birth: `${y}-${p(m)}-${p(d)}`, p_accept: true, p_guardian: minor && guardian });
    setBusy(false);
    if (error) return setErr(errText(error, lang));
    setDone(true);
    router.refresh();
  };

  return (
    <div className="modal on tgate" role="dialog" aria-modal="true" aria-labelledby="tgT">
      <div className="mbox" ref={box} tabIndex={-1}>
        <h2 id="tgT">{t('ข้อกำหนดก่อนเริ่มใช้หอชัวร์', 'Before you use HorSure')}</h2>
        <p className="note">{t('ทุกบัญชีต้องยืนยันครั้งแรกครั้งเดียว', 'Every account confirms this once, on first use.')}</p>
        <ul className="tg-rules">
          <li>{t('ผู้ที่อายุยังไม่ถึง 20 ปีบริบูรณ์ ต้องได้รับความยินยอมจากผู้ปกครองก่อนสมัครใช้บริการ', 'If you are under 20, you need your parent or guardian\'s consent before signing up.')}</li>
          <li>{t('ข้อมูลและวันเกิดต้องเป็นของคุณเองและเป็นความจริง 1 คนใช้ 1 บัญชี', 'Your details and date of birth must be true and your own. One account per person.')}</li>
          <li>{t('หอชัวร์เป็นเว็บกลาง สัญญาเช่าทำระหว่างผู้เช่ากับผู้ลงประกาศโดยตรง', 'HorSure is a marketplace. Leases are made directly between renter and poster.')}</li>
        </ul>
        <form onSubmit={submit} noValidate>
          <fieldset className="tg-dob">
            <legend>{t('วัน เดือน ปีเกิด', 'Date of birth')} <em>*</em></legend>
            <select aria-label={t('วันเกิด', 'Day')} value={d || ''} onChange={pick(setD)}>
              <option value="" disabled>{t('วัน', 'Day')}</option>
              {Array.from({ length: Math.max(maxDay, d) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
            </select>
            <select aria-label={t('เดือนเกิด', 'Month')} value={m || ''} onChange={pick(setM)}>
              <option value="" disabled>{t('เดือน', 'Month')}</option>
              {(lang === 'en' ? MONTHS_EN : MONTHS_TH).map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
            </select>
            <select aria-label={t('ปีเกิด', 'Year')} value={y || ''} onChange={pick(setY)}>
              <option value="" disabled>{t('ปี พ.ศ.', 'Year')}</option>
              {Array.from({ length: 101 }, (_, i) => year - i).map((n) => <option key={n} value={n}>{lang === 'en' ? n : n + 543}</option>)}
            </select>
          </fieldset>
          {tooYoung && <div className="alert red">{t(`อายุไม่ถึง ${MIN_AGE} ปี สมัครใช้งานเองไม่ได้ ตรวจปีเกิดอีกครั้ง`, `You must be at least ${MIN_AGE} to sign up yourself. Check the year.`)}</div>}
          {minor && (
            <div className="alert tg-minor">
              <b>{t(`คุณอายุ ${age} ปี ยังไม่ครบ 20 ปีบริบูรณ์`, `You are ${age}, under 20`)}</b>
              <label className="chk"><input type="checkbox" checked={guardian} onChange={(e) => { setGuardian(e.target.checked); setErr(''); }} />
                <span>{t('ข้าพเจ้ายืนยันว่าได้รับความยินยอมจากพ่อแม่หรือผู้ปกครองตามกฎหมายแล้ว ให้สมัครและใช้บริการหอชัวร์ รวมถึงการจองห้องและชำระค่าจอง', 'I confirm my parent or legal guardian has agreed to me signing up for and using HorSure, including booking rooms and paying booking fees.')} <em>*</em></span></label>
            </div>
          )}
          <label className="chk"><input type="checkbox" checked={accept} onChange={(e) => { setAccept(e.target.checked); setErr(''); }} />
            <span>{t('ข้าพเจ้าได้อ่านและยอมรับ', 'I have read and accept the')} <a href="/terms" target="_blank">{t('เงื่อนไขการใช้งาน', 'Terms of use')}</a> {t('และรับทราบ', 'and acknowledge the')} <a href="/privacy" target="_blank">{t('นโยบายความเป็นส่วนตัว', 'Privacy policy')}</a> <em>*</em></span></label>
          <p className="note">{t('วันเกิดใช้ตรวจอายุเท่านั้น ไม่แสดงให้ผู้ใช้อื่นเห็น', 'Your date of birth is only used to check your age. Other users never see it.')}</p>
          {err && <div className="err" role="alert">{err}</div>}
          <button className="btn" disabled={busy || tooYoung}>{busy ? t('กำลังบันทึก...', 'Saving...') : t('ยอมรับและเริ่มใช้งาน', 'Accept and continue')}</button>
        </form>
        <SignOutButton className="linkbtn tg-out" />
      </div>
    </div>
  );
}
