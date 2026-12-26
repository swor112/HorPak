'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { safeNext } from '@/lib/safe-next';
import Icon from '@/components/site/Icon';
import { useT } from '@/components/site/LangProvider';

type AcctType = 'seeker' | 'owner' | 'resale';

const TYPES = ['seeker', 'owner', 'resale'] as const;

/** ส่วนหัวแบบเดียวกับหน้าแรก (รูปอาคาร + ชื่อเว็บ) แล้ววางการ์ดทับ */
function Shell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  const { t } = useT();
  return (
    <section className="authpg">
      <div className="hx hx-sm">
        <div className="hx-bg" aria-hidden="true" />
        <div className="wrap hx-in">
          <h1 className="hx-title sm"><span className="b1">{t('HorSure', 'HorSure')}</span> <span className="b2">{t('มหาสารคาม', 'Maha Sarakham')}<svg className="swoosh" viewBox="0 0 300 18" aria-hidden="true"><path d="M3 13C80 4 190 2 297 8" /></svg></span></h1>
          <p className="hx-tag">{title}</p>
          <p className="hx-sub">{sub}</p>
        </div>
      </div>
      <div className="wrap"><div className="authcard">{children}</div></div>
    </section>
  );
}

/** ปุ่ม Google ตามแนวทางของ Google (โลโก้ G สี่สี) */
function GoogleBtn({ label, onClick, busy }: { label: string; onClick: () => void; busy: boolean }) {
  const { t } = useT();
  return (
    <button type="button" className="gbtn" disabled={busy} onClick={onClick}>
      <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {busy ? t('กำลังไปหน้า Google...', 'Opening Google...') : label}
    </button>
  );
}

/** เข้าสู่ระบบด้วยบัญชี Google อย่างเดียว · ผู้ใช้ใหม่เลือกประเภทบัญชีและกรอกข้อมูลต่อที่หน้า /welcome */
function LoginForm() {
  const sp = useSearchParams();
  const { lang, t: tx } = useT();
  // รับเฉพาะ path ภายในเว็บ (ขึ้นต้นด้วย / ตัวเดียว) กันลิงก์หลอกพาไปเว็บปลอมหลังล็อกอิน
  const next = safeNext(sp.get('next'));
  // มาจากปุ่มลงประกาศ: ส่งประเภทบัญชีต่อไปให้หน้า /welcome เลือกไว้ให้
  const t = sp.get('type');
  const type = (TYPES as readonly string[]).includes(t ?? '') ? (t as AcctType) : null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(sp.get('error') === 'google' ? tx('เข้าสู่ระบบด้วย Google ไม่สำเร็จ ลองอีกครั้ง', 'Google sign-in failed. Please try again.') : '');

  const google = async () => {
    setBusy(true); setErr('');
    const after = type ? `/welcome?type=${type}&next=${encodeURIComponent(next)}` : `/welcome?next=${encodeURIComponent(next)}`;
    const { error } = await createClient().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(after)}`, queryParams: { prompt: 'select_account' } },
    });
    if (error) { setBusy(false); setErr(error.message.includes('not enabled') ? tx('ระบบเข้าสู่ระบบด้วย Google ยังไม่เปิด ทีมงานกำลังตั้งค่า', 'Google sign-in is not enabled yet. Our team is setting it up.') : errText(error, lang)); }
  };

  return (
    <Shell title={tx('เข้าสู่ระบบ', 'Log in')} sub={tx('เข้าสู่ระบบเพื่อจองหอพักหรือบ้านเช่า ลงประกาศ และดูที่พักที่ถูกใจ', 'Log in to book dorms or houses, post listings and see your saved places')}>
      <h2 className="ac-h"><span className="ac-i"><Icon name="login" size={20} /></span>{tx('เข้าสู่ระบบด้วยบัญชี Google', 'Log in with your Google account')}</h2>
      <GoogleBtn label={tx('เข้าสู่ระบบด้วย Google', 'Continue with Google')} busy={busy} onClick={google} />
      {err && <div className="err">{err}</div>}
      <p className="ac-foot">{tx('การเข้าสู่ระบบถือว่ายอมรับ', 'By logging in you accept our')} <a href="/privacy" target="_blank">{tx('นโยบายความเป็นส่วนตัว', 'Privacy policy')}</a></p>
    </Shell>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
