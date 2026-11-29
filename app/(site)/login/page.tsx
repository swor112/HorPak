'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

type AcctType = 'seeker' | 'owner' | 'resale';

const TYPES: { id: AcctType; title: string; desc: string; note: string }[] = [
  { id: 'seeker', title: 'หาห้อง', desc: 'นักศึกษา / คนที่กำลังหาหอหรือรับสัญญาต่อ', note: 'กรอกแค่ชื่อ เบอร์ LINE ไม่ต้องส่งรูปบัตร' },
  { id: 'owner', title: 'เจ้าของหอ', desc: 'ลงประกาศห้องว่าง หลายห้องในประกาศเดียว', note: 'ยืนยันตัวตนครั้งเดียวหลังสมัคร' },
  { id: 'resale', title: 'ขายต่อสัญญา', desc: 'ย้ายออกก่อนครบสัญญา หาคนมารับห้องและเงินประกันต่อ', note: 'ยืนยันตัวตนและแนบสัญญาเช่าหลังสมัคร' },
];

/** หลังสมัคร คนขายไปยืนยันตัวตนต่อ ลูกค้ากลับไปหน้าที่มา */
const afterSignup = (t: AcctType, next: string) =>
  t === 'owner' ? '/verify?kind=rent' : t === 'resale' ? '/verify?kind=resale' : next;

/** เข้าสู่ระบบ / สมัครสมาชิก · ตอนสมัครเลือกประเภทบัญชี แล้วกรอกข้อมูลตามประเภท */
function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  // รับเฉพาะ path ภายในเว็บ (ขึ้นต้นด้วย / ตัวเดียว) กันลิงก์หลอกพาไปเว็บปลอมหลังล็อกอิน
  const raw = sp.get('next') || '/';
  const next = /^\/(?![\/\\])/.test(raw) ? raw : '/';
  const preType = sp.get('type');
  const [mode, setMode] = useState<'in' | 'up'>(sp.get('mode') === 'up' || preType ? 'up' : 'in');
  const [type, setType] = useState<AcctType | null>(TYPES.some((t) => t.id === preType) ? (preType as AcctType) : null);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [line, setLine] = useState('');
  const [dorm, setDorm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  const switchMode = (m: 'in' | 'up') => { setMode(m); setErr(''); setInfo(''); };

  const signIn = async () => {
    const { error } = await createClient().auth.signInWithPassword({ email, password: pw });
    if (error) {
      const m = error.message;
      return setErr(m.includes('Invalid login') ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
        : m.includes('not confirmed') ? 'ยังไม่ได้ยืนยันอีเมล กรุณากดลิงก์ในอีเมลก่อน' : errText(error));
    }
    router.push(next);
    router.refresh();
  };

  const signUp = async (t: AcctType) => {
    const tel = phone.replace(/[^0-9]/g, '');
    const miss = [];
    if (!name.trim()) miss.push(t === 'seeker' ? 'ชื่อเล่น' : 'ชื่อ-นามสกุล');
    if (t === 'owner' && !dorm.trim()) miss.push('ชื่อหอพัก');
    if (!/^0\d{8,9}$/.test(tel)) miss.push('เบอร์โทร (ตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0)');
    if (!line.trim()) miss.push('LINE ID');
    if (!email.trim()) miss.push('อีเมล');
    if (pw.length < 8) miss.push('รหัสผ่านอย่างน้อย 8 ตัวอักษร');
    if (miss.length) return setErr('ยังขาด: ' + miss.join(', '));
    const dest = afterSignup(t, next);
    const { data, error } = await createClient().auth.signUp({
      email, password: pw,
      options: {
        emailRedirectTo: `${location.origin}${dest}`,
        data: { account_type: t, nickname: name.trim(), phone: tel, line_id: line.trim(), ...(t === 'owner' ? { dorm_name: dorm.trim() } : {}) },
      },
    });
    if (error) return setErr(error.message.includes('already registered') ? 'อีเมลนี้สมัครแล้ว กรุณาเข้าสู่ระบบ' : errText(error));
    if (!data.session) return setInfo(t === 'seeker'
      ? 'สมัครแล้ว กรุณากดลิงก์ยืนยันในอีเมลของคุณ แล้วกลับมาเข้าสู่ระบบ'
      : 'สมัครแล้ว กรุณากดลิงก์ยืนยันในอีเมล ระบบจะพาไปยืนยันตัวตนต่อเพื่อเริ่มลงประกาศ');
    router.push(dest);
    router.refresh();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(''); setInfo('');
    if (mode === 'in' && pw.length < 8) return setErr('รหัสผ่านอย่างน้อย 8 ตัวอักษร');
    setBusy(true);
    try {
      await (mode === 'in' ? signIn() : signUp(type!));
    } finally {
      setBusy(false);
    }
  };

  const tabs = (
    <div className="tabs">
      <button type="button" className={mode === 'in' ? 'on' : ''} onClick={() => switchMode('in')}>เข้าสู่ระบบ</button>
      <button type="button" className={mode === 'up' ? 'on' : ''} onClick={() => switchMode('up')}>สมัครสมาชิก</button>
    </div>
  );

  // สมัคร ขั้นที่ 1: เลือกประเภทบัญชี
  if (mode === 'up' && !type) return (
    <div className="wrap"><div className="box auth">
      {tabs}
      <p className="note" style={{ marginTop: 0, marginBottom: 12 }}>คุณจะใช้หอชัวร์ทำอะไร</p>
      <div className="who" style={{ gridTemplateColumns: '1fr' }}>
        {TYPES.map((t) => (
          <button key={t.id} type="button" onClick={() => { setType(t.id); setErr(''); }}>
            <b>{t.title}</b><span>{t.desc}</span><em>{t.note}</em>
          </button>
        ))}
      </div>
      <p className="note" style={{ marginTop: 12 }}>เปลี่ยนใจทีหลังได้ บัญชีเดียวใช้ได้ทั้งหาห้องและลงประกาศ</p>
    </div></div>
  );

  const seller = type === 'owner' || type === 'resale';
  const tInfo = TYPES.find((t) => t.id === type);

  return (
    <div className="wrap"><div className="box auth">
      {tabs}
      {mode === 'up' && tInfo && (
        <p className="note" style={{ marginTop: 0, marginBottom: 12 }}>
          สมัครแบบ <b style={{ color: 'var(--ink)' }}>{tInfo.title}</b> · <button type="button" className="linkbtn" onClick={() => setType(null)}>เปลี่ยน</button>
        </p>
      )}
      <form onSubmit={submit} noValidate={mode === 'up'}>
        {mode === 'up' && <>
          <label htmlFor="name">{seller ? 'ชื่อ-นามสกุล' : 'ชื่อเล่น'} <em>*</em></label>
          <input id="name" autoComplete={seller ? 'name' : 'nickname'} maxLength={120} value={name} onChange={(e) => setName(e.target.value)}
            placeholder={seller ? 'ตามบัตรประชาชน ใช้ตอนยืนยันตัวตน' : 'ให้เจ้าของหอเรียกได้'} />
          {type === 'owner' && <>
            <label htmlFor="dorm" style={{ marginTop: 10 }}>ชื่อหอพัก <em>*</em></label>
            <input id="dorm" maxLength={120} value={dorm} onChange={(e) => setDorm(e.target.value)} />
          </>}
          <div className="grid2" style={{ marginTop: 10, marginBottom: 0 }}>
            <div><label htmlFor="phone">เบอร์โทร <em>*</em></label>
              <input id="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={15} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08xxxxxxxx" /></div>
            <div><label htmlFor="line">LINE ID <em>*</em></label>
              <input id="line" maxLength={50} value={line} onChange={(e) => setLine(e.target.value)} /></div>
          </div>
          <p className="note" style={{ marginTop: 6 }}>
            {seller ? 'เบอร์และ LINE แสดงให้ลูกค้าเห็นเฉพาะหลังชำระค่าบริการครบแล้ว' : 'เบอร์และ LINE ส่งให้ผู้ลงประกาศเฉพาะห้องที่คุณขอติดต่อเท่านั้น'}
          </p>
        </>}
        <label htmlFor="email" style={{ marginTop: mode === 'up' ? 10 : 0 }}>อีเมล {mode === 'up' && <em>*</em>}</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="pw" style={{ marginTop: 10 }}>รหัสผ่าน {mode === 'up' && <em>*</em>}</label>
        <input id="pw" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required value={pw} onChange={(e) => setPw(e.target.value)}
          placeholder={mode === 'up' ? 'อย่างน้อย 8 ตัวอักษร' : undefined} />
        {err && <div className="err">{err}</div>}
        {info && <div className="okmsg">{info}</div>}
        <button className="btn" disabled={busy} style={{ width: '100%', marginTop: 14 }}>
          {busy ? 'กำลังดำเนินการ...' : mode === 'in' ? 'เข้าสู่ระบบ' : seller ? 'สมัครแล้วไปยืนยันตัวตน' : 'สมัครสมาชิก'}
        </button>
      </form>
      <p className="note" style={{ marginTop: 12 }}>
        {mode === 'in' ? 'บัญชีเดียวใช้ได้ทั้งหาห้องและลงประกาศ'
          : <>การสมัครถือว่ายอมรับ <a href="/privacy" target="_blank">นโยบายความเป็นส่วนตัว</a></>}
      </p>
    </div></div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
