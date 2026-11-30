'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

/**
 * ตั้งรหัสผ่านใหม่ (เปิดจากลิงก์ในอีเมล "ลืมรหัสผ่าน")
 * รองรับ 2 แบบ: ลิงก์แบบ ?code= (ต้องเปิดในเบราว์เซอร์เดียวกับที่กดขอ) และ ?token_hash=&type=recovery (เปิดเครื่องไหนก็ได้)
 */
function ResetForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const sb = useMemo(() => createClient(), []);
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
    if (pw.length < 8) return setErr('รหัสผ่านอย่างน้อย 8 ตัวอักษร');
    if (pw !== pw2) return setErr('รหัสผ่านทั้ง 2 ช่องยังไม่ตรงกัน');
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(error.message.includes('different from the old') ? 'รหัสใหม่ต้องไม่ซ้ำกับรหัสเดิม' : errText(error));
    setState('done');
    setTimeout(() => { router.push('/'); router.refresh(); }, 1500);
  };

  return (
    <div className="wrap"><div className="box auth">
      <h2 style={{ marginBottom: 6 }}>ตั้งรหัสผ่านใหม่</h2>
      {state === 'checking' && <p className="note">กำลังตรวจลิงก์...</p>}
      {state === 'bad' && <>
        <div className="alert red">ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว</div>
        <p className="note">ลิงก์ใช้ได้ครั้งเดียวภายใน 1 ชั่วโมง และควรเปิดในเบราว์เซอร์เดียวกับที่กดขอ</p>
        <Link className="btn" href="/login?mode=forgot" style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>ขอลิงก์ใหม่</Link>
      </>}
      {state === 'done' && <div className="alert ok">ตั้งรหัสผ่านใหม่แล้ว กำลังพาเข้าสู่ระบบ...</div>}
      {state === 'ready' && (
        <form onSubmit={save} noValidate>
          <label htmlFor="npw">รหัสผ่านใหม่</label>
          <div className="pw-wrap">
            <input id="npw" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="อย่างน้อย 8 ตัวอักษร" />
            <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-label={show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>{show ? 'ซ่อน' : 'แสดง'}</button>
          </div>
          <label htmlFor="npw2" style={{ marginTop: 10 }}>พิมพ์อีกครั้ง</label>
          <input id="npw2" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          {err && <div className="err">{err}</div>}
          <button className="btn" disabled={busy} style={{ width: '100%', marginTop: 14 }}>{busy ? 'กำลังบันทึก...' : 'บันทึกรหัสผ่านใหม่'}</button>
        </form>
      )}
    </div></div>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><ResetForm /></Suspense>;
}
