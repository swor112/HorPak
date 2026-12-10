'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { useT } from '@/components/site/LangProvider';

/**
 * ตั้งรหัสผ่านใหม่ (เปิดจากลิงก์ในอีเมล "ลืมรหัสผ่าน")
 * รองรับ 2 แบบ: ลิงก์แบบ ?code= (ต้องเปิดในเบราว์เซอร์เดียวกับที่กดขอ) และ ?token_hash=&type=recovery (เปิดเครื่องไหนก็ได้)
 */
function ResetForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const sb = useMemo(() => createClient(), []);
  const { t } = useT();
  const [state, setState] = useState<'checking' | 'ready' | 'bad' | 'done'>('checking');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const tokenHash = sp.get('token_hash');
      const code = sp.get('code');
      if (tokenHash) {
        const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
        if (alive) setState(error ? 'bad' : 'ready');
        return;
      }
      if (code) {
        const { error } = await sb.auth.exchangeCodeForSession(code);
        // เบราว์เซอร์อาจแลกโค้ดให้เองแล้ว ถ้ามี session อยู่ถือว่าใช้ได้
        const { data } = await sb.auth.getSession();
        if (alive) setState(!error || data.session ? 'ready' : 'bad');
        return;
      }
      const { data } = await sb.auth.getSession();
      if (alive) setState(data.session ? 'ready' : 'bad');
    })();
    return () => { alive = false; };
  }, [sb, sp]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (pw.length < 8) return setErr(t('รหัสผ่านอย่างน้อย 8 ตัวอักษร', 'Password must be at least 8 characters'));
    if (pw !== pw2) return setErr(t('รหัสผ่านทั้ง 2 ช่องยังไม่ตรงกัน', 'The two passwords do not match'));
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(error.message.includes('different from the old') ? t('รหัสใหม่ต้องไม่ซ้ำกับรหัสเดิม', 'The new password must differ from the old one') : errText(error));
    setState('done');
    setTimeout(() => { router.push('/'); router.refresh(); }, 1500);
  };

  return (
    <div className="wrap"><div className="box auth">
      <h2 style={{ marginBottom: 6 }}>{t('ตั้งรหัสผ่านใหม่', 'Set a new password')}</h2>
      {state === 'checking' && <p className="note">{t('กำลังตรวจลิงก์...', 'Checking link...')}</p>}
      {state === 'bad' && <>
        <div className="alert red">{t('ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว', 'This link has expired or was already used')}</div>
        <p className="note">{t('ลิงก์ใช้ได้ครั้งเดียวภายใน 1 ชั่วโมง และควรเปิดในเบราว์เซอร์เดียวกับที่กดขอ', 'Links work once, within 1 hour, in the same browser you requested them from')}</p>
        <Link className="btn" href="/login" style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>{t('เข้าสู่ระบบ', 'Log in')}</Link>
      </>}
      {state === 'done' && <div className="alert ok">{t('ตั้งรหัสผ่านใหม่แล้ว กำลังพาเข้าสู่ระบบ...', 'Password updated. Logging you in...')}</div>}
      {state === 'ready' && (
        <form onSubmit={save} noValidate>
          <label htmlFor="npw">{t('รหัสผ่านใหม่', 'New password')}</label>
          <div className="pw-wrap">
            <input id="npw" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t('อย่างน้อย 8 ตัวอักษร', 'At least 8 characters')} />
            <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-label={show ? t('ซ่อนรหัสผ่าน', 'Hide password') : t('แสดงรหัสผ่าน', 'Show password')}>{show ? t('ซ่อน', 'Hide') : t('แสดง', 'Show')}</button>
          </div>
          <label htmlFor="npw2" style={{ marginTop: 10 }}>{t('พิมพ์อีกครั้ง', 'Type it again')}</label>
          <input id="npw2" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          {err && <div className="err">{err}</div>}
          <button className="btn" disabled={busy} style={{ width: '100%', marginTop: 14 }}>{busy ? t('กำลังบันทึก...', 'Saving...') : t('บันทึกรหัสผ่านใหม่', 'Save new password')}</button>
        </form>
      )}
    </div></div>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><ResetForm /></Suspense>;
}
