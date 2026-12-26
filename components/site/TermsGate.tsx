'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { ADULT_AGE, MIN_AGE, ageOf, daysInMonth, todayTH } from '@/lib/age';
import Icon from './Icon';
import SignOutButton from './SignOutButton';
import { useT } from './LangProvider';

const MONTHS_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const Tick = ({ w = 3 }: { w?: number }) => <path d="m8 12.3 2.8 2.8 5.4-5.8" fill="none" stroke="#fff" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
const Shield = ({ size }: { size: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d="M12 1.5 3 5v6.5c0 5.3 3.8 9.4 9 11 5.2-1.6 9-5.7 9-11V5z" fill="url(#tgG)" /><Tick w={2.4} /></svg>
);

/** ภาพประกอบหัวหน้าต่าง: บัตร + โล่ติ๊กถูก */
const Art = () => (
  <svg className="tg-art" viewBox="0 0 200 120" aria-hidden="true">
    <defs>
      <linearGradient id="tgG" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#2f8dff" /><stop offset="1" stopColor="#0a4fe0" /></linearGradient>
      <linearGradient id="tgC" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff" /><stop offset="1" stopColor="#dbe9ff" /></linearGradient>
    </defs>
    <circle cx="74" cy="56" r="50" fill="#8fbcff" opacity=".45" />
    <g transform="rotate(-13 80 64)">
      <rect x="22" y="31" width="122" height="76" rx="13" fill="#7fb0f8" /><rect x="22" y="26" width="122" height="76" rx="13" fill="url(#tgC)" />
      <rect x="34" y="40" width="42" height="48" rx="8" fill="#fff" /><circle cx="55" cy="57" r="9" fill="url(#tgG)" /><path d="M39 84c1-11 7-15 16-15s15 4 16 15z" fill="url(#tgG)" />
      <path d="M88 46h42M88 61h42M88 76h26" stroke="#8db6f5" strokeWidth="7" strokeLinecap="round" />
    </g>
    <path d="m152 28-3-11M163 28l9-14M171 37l14-6" stroke="#2f8dff" strokeWidth="6" strokeLinecap="round" />
    <svg x="128" y="40" width="56" height="64" viewBox="0 0 24 24" preserveAspectRatio="none"><path d="M12 1.5 3 5v6.5c0 5.3 3.8 9.4 9 11 5.2-1.6 9-5.7 9-11V5z" fill="url(#tgG)" /><Tick w={2.6} /></svg>
  </svg>
);

/**
 * หน้าต่างบังคับครั้งแรกที่บัญชีเข้าใช้: วันเกิด + ยอมรับเงื่อนไข · ไม่ถึง 20 ปี ต้องติ๊กว่าผู้ปกครองยินยอมแล้ว
 * กด ✕ ปิดดูหน้านั้นต่อได้ แต่จะเด้งใหม่เมื่อเปลี่ยนหน้าหรือโหลดใหม่ จนกว่าจะยอมรับ (ฐานข้อมูลกันจอง/ลงประกาศไว้อยู่แล้ว)
 * หน้าเงื่อนไข/นโยบายยังเปิดอ่านได้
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
  // หน้าที่กด ✕ ไว้ · เปลี่ยนหน้าแล้วเด้งใหม่
  const [closed, setClosed] = useState<string | null>(null);
  useEffect(() => { setClosed((c) => (c === path ? c : null)); }, [path]);
  const show = !done && !reading && closed !== path;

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
        <div className="tg-head">
          <Art />
          <div>
            <h2 id="tgT">{t('ยืนยันการใช้สิทธิ์', 'Confirm your access')}</h2>
            <p>{t('เพื่อความปลอดภัยของบัญชี และการใช้งานที่ดียิ่งขึ้น', 'For a safer account and a better experience')}</p>
          </div>
          <button type="button" className="tg-x" aria-label={t('ปิด', 'Close')} onClick={() => setClosed(path)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>
          </button>
        </div>
        <div className="tg-body">
        <svg className="tg-wave" viewBox="0 0 400 92" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 14C70 16 120 74 200 80S330 16 400 14V92H0z" /><path d="M0 36C60 38 110 86 200 91S340 38 400 36V92H0z" />
        </svg>
        <section className="tg-info">
          <Shield size={38} />
          <div>
            <h3>{t('ข้อกำหนดก่อนเริ่มใช้ HorSure', 'Before you use HorSure')}</h3>
            <ul className="tg-rules">
              <li>{t('ผู้ที่อายุยังไม่ถึง 20 ปีบริบูรณ์ ต้องได้รับความยินยอมจากผู้ปกครองก่อนสมัครใช้บริการ', 'If you are under 20, you need your parent or guardian\'s consent before signing up.')}</li>
              <li>{t('ข้อมูลและวันเกิดต้องเป็นของคุณเองและเป็นความจริง 1 คนใช้ 1 บัญชี', 'Your details and date of birth must be true and your own. One account per person.')}</li>
              <li>{t('HorSure เป็นเว็บกลาง สัญญาเช่าทำระหว่างผู้เช่ากับผู้ลงประกาศโดยตรง', 'HorSure is a marketplace. Leases are made directly between renter and poster.')}</li>
            </ul>
          </div>
        </section>
        <form onSubmit={submit} noValidate>
          <fieldset className="tg-dob">
            <legend><Icon name="calendar" size={24} />{t('วัน เดือน ปีเกิด', 'Date of birth')} <em>*</em></legend>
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
            <div className="tg-minor">
              <span className="tg-warn" aria-hidden="true">!</span>
              <div><b>{t(`คุณอายุ ${age} ปี ยังไม่ครบ 20 ปีบริบูรณ์`, `You are ${age}, under 20`)}</b>
              <label className="chk"><input type="checkbox" checked={guardian} onChange={(e) => { setGuardian(e.target.checked); setErr(''); }} />
                <span>{t('ข้าพเจ้ายืนยันว่าได้รับความยินยอมจากพ่อแม่หรือผู้ปกครองตามกฎหมายแล้ว ให้สมัครและใช้บริการ HorSure รวมถึงการจองห้องและชำระค่าจอง', 'I confirm my parent or legal guardian has agreed to me signing up for and using HorSure, including booking rooms and paying booking fees.')} <em>*</em></span></label></div>
            </div>
          )}
          <label className="chk"><input type="checkbox" checked={accept} onChange={(e) => { setAccept(e.target.checked); setErr(''); }} />
            <span>{t('ข้าพเจ้าได้อ่านและยอมรับ', 'I have read and accept the')} <a href="/terms" target="_blank">{t('เงื่อนไขการใช้งาน', 'Terms of use')}</a> {t('และรับทราบ', 'and acknowledge the')} <a href="/privacy" target="_blank">{t('นโยบายความเป็นส่วนตัว', 'Privacy policy')}</a> <em>*</em></span></label>
          <p className="tg-note"><Icon name="shield" size={20} />{t('วันเกิดใช้ตรวจอายุเท่านั้น ไม่แสดงให้ผู้ใช้อื่นเห็น', 'Your date of birth is only used to check your age. Other users never see it.')}</p>
          {err && <div className="err" role="alert">{err}</div>}
          <button className="btn" disabled={busy || tooYoung}>{busy ? t('กำลังบันทึก...', 'Saving...') : <><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#fff" /><path d="m7.5 12.3 3 3 6-6.2" fill="none" stroke="#0f5fe8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>{t('ยอมรับและเริ่มใช้งาน', 'Accept and continue')}<Icon name="right" size={22} className="tg-go" /></>}</button>
        </form>
        <SignOutButton className="tg-out" />
        </div>
      </div>
    </div>
  );
}
