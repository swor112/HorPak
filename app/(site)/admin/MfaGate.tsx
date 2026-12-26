'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

/**
 * ยืนยัน 2 ชั้นสำหรับแอดมิน (TOTP เช่น Google Authenticator)
 * ฐานข้อมูลให้สิทธิ์แอดมินเฉพาะ session ที่ยืนยัน 2 ชั้นแล้ว (aal2) · หน้านี้ใช้ตั้งค่าครั้งแรกและยืนยันทุกครั้งที่ล็อกอิน
 */
export default function MfaGate() {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [tryNo, setTryNo] = useState(0);

  // อ่านไม่สำเร็จต้องให้ลองใหม่ ห้ามขึ้นปุ่ม "เริ่มตั้งค่า" กับคนที่ตั้งไว้แล้ว
  useEffect(() => {
    let on = true;
    sb.auth.mfa.listFactors().then(({ data, error }) => {
      if (!on) return;
      if (error) return setLoadErr(errText(error));
      const verified = data.totp.find((f) => f.status === 'verified');
      if (verified) setFactorId(verified.id);
      setReady(true);
    });
    return () => { on = false; };
  }, [sb, tryNo]);

  const startEnroll = async () => {
    setErr(''); setBusy(true);
    // ล้างตัวที่ตั้งค้างไว้แต่ยังไม่ยืนยัน
    const { data: list } = await sb.auth.mfa.listFactors();
    for (const f of list?.all ?? []) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `HorSure แอดมิน ${Date.now()}` });
    setBusy(false);
    if (error) return setErr(errText(error));
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = enroll?.id ?? factorId;
    if (!id || !/^\d{6}$/.test(code)) return setErr('ใส่รหัส 6 หลักจากแอป');
    setErr(''); setBusy(true);
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: id, code });
    setBusy(false);
    if (error) return setErr(error.message.includes('Invalid') ? 'รหัสไม่ถูกต้องหรือหมดเวลา ลองรหัสใหม่จากแอป' : errText(error));
    router.refresh();
  };

  if (loadErr) return <div className="alert red" role="alert">{loadErr} <button type="button" className="linkbtn" onClick={() => { setLoadErr(''); setTryNo((n) => n + 1); }}>ลองใหม่</button></div>;
  if (!ready) return <p className="note">กำลังโหลด...</p>;

  const codeForm = (
    <form onSubmit={verify} style={{ marginTop: 12 }}>
      <label htmlFor="mfa">รหัส 6 หลักจากแอป</label>
      <input id="mfa" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} style={{ fontSize: 22, letterSpacing: 6, maxWidth: 200 }} />
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy} style={{ marginTop: 10 }}>{busy ? 'กำลังตรวจ...' : 'ยืนยัน'}</button>
    </form>
  );

  return (
    <div className="box" style={{ maxWidth: 560 }}>
      <h2>ยืนยัน 2 ชั้นก่อนใช้สิทธิ์แอดมิน</h2>
      {factorId && !enroll ? (
        <>
          <p className="note">เปิดแอป Google Authenticator (หรือแอปยืนยันตัวตนที่ตั้งไว้) แล้วใส่รหัส 6 หลักของ &quot;HorSure&quot;</p>
          {codeForm}
        </>
      ) : enroll ? (
        <>
          <ol className="note" style={{ paddingLeft: 20 }}>
            <li>ติดตั้งแอป <b>Google Authenticator</b> ในมือถือ (ฟรี)</li>
            <li>กด <b>+</b> แล้วเลือก <b>สแกนคิวอาร์โค้ด</b> สแกนรูปด้านล่าง</li>
            <li>ใส่รหัส 6 หลักที่แอปแสดง</li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="mfa-qr"><img src={enroll.qr} alt="QR สำหรับแอปยืนยันตัวตน" width={200} height={200} /></div>
          <p className="note">สแกนไม่ได้? ใส่รหัสนี้ในแอปแทน: <code style={{ userSelect: 'all' }}>{enroll.secret}</code></p>
          {codeForm}
        </>
      ) : (
        <>
          <p className="note">สิทธิ์แอดมินทำได้ทุกอย่าง (ระงับบัญชี ซ่อน/ลบประกาศ แก้ค่าบริการ) จึงต้องมีรหัสจากมือถืออีกชั้น
            ถ้ารหัสผ่านหลุด คนอื่นก็ยังใช้สิทธิ์แอดมินไม่ได้ · ตั้งค่าครั้งเดียว ใช้เวลาประมาณ 1 นาที</p>
          {err && <div className="err">{err}</div>}
          <button className="btn" disabled={busy} onClick={startEnroll}>{busy ? 'กำลังเตรียม...' : 'เริ่มตั้งค่ายืนยัน 2 ชั้น'}</button>
        </>
      )}
    </div>
  );
}
