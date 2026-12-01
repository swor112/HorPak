'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import Icon, { type IconName } from '@/components/site/Icon';

type AcctType = 'seeker' | 'owner' | 'resale';

const TYPES: { id: AcctType; title: string; desc: string; icon: IconName }[] = [
  { id: 'seeker', title: 'หาห้อง', desc: 'นักศึกษา / คนที่กำลังหาหอหรือรับสัญญาต่อ', icon: 'search' },
  { id: 'owner', title: 'เจ้าของหอ', desc: 'ลงประกาศห้องว่าง หลายห้องในประกาศเดียว', icon: 'building' },
  { id: 'resale', title: 'ขายต่อสัญญา', desc: 'ย้ายออกก่อนครบสัญญา หาคนมารับห้องต่อ', icon: 'swap' },
];

/** ส่วนหัวแบบเดียวกับหน้าแรก (รูปอาคาร + ชื่อเว็บ) แล้ววางการ์ดทับ */
function Shell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="authpg">
      <div className="hx hx-sm">
        <div className="hx-bg" aria-hidden="true" />
        <div className="wrap hx-in">
          <h1 className="hx-title sm"><span className="b1">หอชัวร์</span> <span className="b2">มหาสารคาม<svg className="swoosh" viewBox="0 0 300 18" aria-hidden="true"><path d="M3 13C80 4 190 2 297 8" /></svg></span></h1>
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
  return (
    <button type="button" className="gbtn" disabled={busy} onClick={onClick}>
      <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {busy ? 'กำลังไปหน้า Google...' : label}
    </button>
  );
}

/** เข้าสู่ระบบ / สมัคร ด้วยบัญชี Google · สมัครใหม่เลือกประเภทบัญชีก่อน แล้วกรอกข้อมูลต่อที่หน้า /welcome */
function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  // รับเฉพาะ path ภายในเว็บ (ขึ้นต้นด้วย / ตัวเดียว) กันลิงก์หลอกพาไปเว็บปลอมหลังล็อกอิน
  const raw = sp.get('next') || '/';
  const next = /^\/(?![\/\\])/.test(raw) ? raw : '/';
  const preType = sp.get('type');
  const [mode, setMode] = useState<'in' | 'up' | 'email' | 'forgot'>(
    sp.get('mode') === 'email' ? 'email' : sp.get('mode') === 'forgot' ? 'forgot' : sp.get('mode') === 'up' || preType ? 'up' : 'in');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(sp.get('error') === 'google' ? 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ ลองอีกครั้ง' : '');
  const [info, setInfo] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [cool, setCool] = useState(0);

  useEffect(() => {
    if (cool <= 0) return;
    const t = setTimeout(() => setCool(cool - 1), 1000);
    return () => clearTimeout(t);
  }, [cool]);

  const switchMode = (m: typeof mode) => { setMode(m); setErr(''); setInfo(''); };

  const google = async (type?: AcctType) => {
    setBusy(true); setErr('');
    const after = type ? `/welcome?type=${type}&next=${encodeURIComponent(next)}` : `/welcome?next=${encodeURIComponent(next)}`;
    const { error } = await createClient().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(after)}`, queryParams: { prompt: 'select_account' } },
    });
    if (error) { setBusy(false); setErr(error.message.includes('not enabled') ? 'ระบบเข้าสู่ระบบด้วย Google ยังไม่เปิด ทีมงานกำลังตั้งค่า' : errText(error)); }
  };

  // บัญชีเดิมที่สมัครด้วยอีเมล (เช่น แอดมิน) ยังเข้าได้
  const emailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password: pw });
    setBusy(false);
    if (error) return setErr(error.message.includes('Invalid login') ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : errText(error));
    router.push(next); router.refresh();
  };

  const forgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setErr('ใส่อีเมลที่ใช้สมัครให้ถูกต้องก่อน');
    setErr(''); setBusy(true);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/reset-password` });
    setBusy(false);
    if (error) return setErr(errText(error));
    setCool(60);
    setInfo(`ถ้ามีบัญชีของ ${email.trim()} ระบบส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว เช็กกล่องจดหมาย (และกล่องสแปม)`);
  };

  const tabs = (
    <div className="seg" role="tablist" aria-label="เข้าสู่ระบบหรือสมัครสมาชิก">
      <button type="button" role="tab" aria-selected={mode === 'in'} className={mode === 'in' ? 'on' : ''} onClick={() => switchMode('in')}><Icon name="login" />เข้าสู่ระบบ</button>
      <button type="button" role="tab" aria-selected={mode === 'up'} className={mode === 'up' ? 'on' : ''} onClick={() => switchMode('up')}><Icon name="userplus" />สมัครสมาชิก</button>
    </div>
  );
  const msgs = <>{err && <div className="err">{err}</div>}{info && <div className="okmsg">{info}</div>}</>;

  if (mode === 'email' || mode === 'forgot') return (
    <Shell title={mode === 'email' ? 'เข้าด้วยอีเมล' : 'ลืมรหัสผ่าน'} sub={mode === 'email' ? 'สำหรับบัญชีเดิมที่สมัครด้วยอีเมล' : 'ใส่อีเมลที่ใช้สมัคร ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ให้'}>
      <h2 className="ac-h"><span className="ac-i"><Icon name="mail" size={20} /></span>{mode === 'email' ? 'เข้าด้วยอีเมล (บัญชีเดิม)' : 'ลืมรหัสผ่าน'}</h2>
      <form onSubmit={mode === 'email' ? emailLogin : forgot} noValidate>
        <label htmlFor="email">อีเมล</label>
        <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode === 'email' && <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10 }}>
            <label htmlFor="pw" style={{ margin: 0 }}>รหัสผ่าน</label>
            <button type="button" className="linkbtn" style={{ fontSize: 13 }} onClick={() => switchMode('forgot')}>ลืมรหัสผ่าน?</button>
          </div>
          <input id="pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </>}
        {msgs}
        <button className="btn big" disabled={busy || (mode === 'forgot' && cool > 0)} style={{ width: '100%', marginTop: 16 }}>
          {busy ? 'กำลังดำเนินการ...' : mode === 'email' ? 'เข้าสู่ระบบ' : cool > 0 ? `ขอลิงก์ใหม่ได้ใน ${cool} วินาที` : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}
        </button>
      </form>
      <button type="button" className="btn sec big" style={{ width: '100%', marginTop: 10 }} onClick={() => switchMode('in')}>กลับไปเข้าสู่ระบบด้วย Google</button>
    </Shell>
  );

  if (mode === 'up') return (
    <Shell title="สมัครสมาชิกฟรี" sub="เลือกว่าคุณจะใช้หอชัวร์ทำอะไร แล้วสมัครด้วยบัญชี Google ได้เลย">
      {tabs}
      <p className="ac-lead">คุณจะใช้หอชัวร์ทำอะไร?</p>
      <div className="typebtns">
        {TYPES.map((t) => (
          <button key={t.id} type="button" disabled={busy} onClick={() => google(t.id)} className={`typebtn t-${t.id}${preType === t.id ? ' on' : ''}`}>
            <span className="tb-i"><Icon name={t.icon} size={24} /></span>
            <span className="tb-t"><b>{t.title}</b><span>{t.desc}</span></span>
            <span className="tb-go"><Icon name="right" size={20} /></span>
          </button>
        ))}
      </div>
      {busy && <p className="note" style={{ textAlign: 'center' }}>กำลังไปหน้า Google...</p>}
      {msgs}
      <p className="ac-foot">การสมัครถือว่ายอมรับ <a href="/privacy" target="_blank">นโยบายความเป็นส่วนตัว</a> · เปลี่ยนประเภทบัญชีทีหลังได้</p>
    </Shell>
  );

  return (
    <Shell title="ยินดีต้อนรับกลับมา" sub="เข้าสู่ระบบเพื่อจองห้อง ดูการจอง และหอที่ถูกใจ">
      {tabs}
      <p className="ac-lead">เข้าสู่ระบบด้วยบัญชี Google ไม่ต้องตั้งรหัสผ่าน</p>
      <GoogleBtn label="เข้าสู่ระบบด้วย Google" busy={busy} onClick={() => google()} />
      {msgs}
      <div className="ac-or"><span>หรือ</span></div>
      <div className="ac-alt">
        <button type="button" className="btn sec" onClick={() => switchMode('up')}><Icon name="userplus" size={18} />สมัครสมาชิกใหม่</button>
        <button type="button" className="btn sec" onClick={() => switchMode('email')}><Icon name="mail" size={18} />บัญชีเดิมที่ใช้อีเมล</button>
      </div>
    </Shell>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
