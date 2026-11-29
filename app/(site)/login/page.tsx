'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

/** เข้าสู่ระบบ / สมัครสมาชิก ด้วยอีเมลและรหัสผ่าน (ใช้บัญชีเดียวกันทั้งนักศึกษาและผู้ลงประกาศ) */
function LoginForm() {
  const router = useRouter();
  // รับเฉพาะ path ภายในเว็บ (ขึ้นต้นด้วย / ตัวเดียว) กันลิงก์หลอกพาไปเว็บปลอมหลังล็อกอิน
  const raw = useSearchParams().get('next') || '/';
  const next = /^\/(?![\/\\])/.test(raw) ? raw : '/';
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(''); setInfo('');
    if (pw.length < 8) return setErr('รหัสผ่านอย่างน้อย 8 ตัวอักษร');
    setBusy(true);
    const sb = createClient();
    const res = mode === 'in'
      ? await sb.auth.signInWithPassword({ email, password: pw })
      : await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: `${location.origin}${next}` } });
    setBusy(false);
    if (res.error) {
      const m = res.error.message;
      return setErr(m.includes('Invalid login') ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
        : m.includes('not confirmed') ? 'ยังไม่ได้ยืนยันอีเมล กรุณากดลิงก์ในอีเมลก่อน'
        : m.includes('already registered') ? 'อีเมลนี้สมัครแล้ว กรุณาเข้าสู่ระบบ' : errText(res.error));
    }
    if (!res.data.session) return setInfo('สมัครแล้ว กรุณากดลิงก์ยืนยันในอีเมลของคุณ แล้วกลับมาเข้าสู่ระบบ');
    router.push(next);
    router.refresh();
  };

  return (
    <div className="wrap"><div className="box auth">
      <div className="tabs">
        <button type="button" className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>เข้าสู่ระบบ</button>
        <button type="button" className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>สมัครสมาชิก</button>
      </div>
      <form onSubmit={submit}>
        <label htmlFor="email">อีเมล</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="pw" style={{ marginTop: 10 }}>รหัสผ่าน</label>
        <input id="pw" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required value={pw} onChange={(e) => setPw(e.target.value)} />
        {err && <div className="err">{err}</div>}
        {info && <div className="okmsg">{info}</div>}
        <button className="btn" disabled={busy} style={{ width: '100%', marginTop: 14 }}>{busy ? 'กำลังดำเนินการ...' : mode === 'in' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</button>
      </form>
      <p className="note" style={{ marginTop: 12 }}>บัญชีเดียวใช้ได้ทั้งหาห้องและลงประกาศ{mode === 'up' && <> · การสมัครถือว่ายอมรับ <a href="/privacy" target="_blank">นโยบายความเป็นส่วนตัว</a></>}</p>
    </div></div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
