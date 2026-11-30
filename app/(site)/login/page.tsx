'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

type AcctType = 'seeker' | 'owner' | 'resale';

const TYPES: { id: AcctType; title: string; desc: string; note: string }[] = [
  { id: 'seeker', title: 'หาห้อง', desc: 'นักศึกษา / คนที่กำลังหาหอหรือรับสัญญาต่อ', note: 'กรอกแค่ชื่อ เบอร์ LINE ไม่ต้องส่งรูปบัตร' },
  { id: 'owner', title: 'เจ้าของหอ', desc: 'ลงประกาศห้องว่าง หลายห้องในประกาศเดียว', note: 'ยืนยันตัวตนครั้งเดียวหลังสมัคร' },
  { id: 'resale', title: 'ขายต่อสัญญา', desc: 'ย้ายออกก่อนครบสัญญา หาคนมารับห้องและเงินประกันต่อ', note: 'ยืนยันตัวตนและแนบสัญญาเช่าหลังสมัคร' },
];

/** โดเมนอีเมลที่พิมพ์ผิดบ่อย → ที่ถูก (เตือนก่อนสมัคร กันลืมรหัสแล้วรับอีเมลกู้คืนไม่ได้) */
const TYPO: Record<string, string> = {
  'gmail.co': 'gmail.com', 'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com', 'hotmail.co': 'hotmail.com', 'hotmial.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'outlook.co': 'outlook.com', 'outlok.com': 'outlook.com',
  'yahoo.co': 'yahoo.com', 'yaho.com': 'yahoo.com', 'icloud.co': 'icloud.com', 'icoud.com': 'icloud.com',
};
const emailFix = (e: string) => {
  const [u, d] = e.trim().toLowerCase().split('@');
  return u && d && TYPO[d] ? `${u}@${TYPO[d]}` : null;
};
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>(sp.get('mode') === 'up' || preType ? 'up' : sp.get('mode') === 'forgot' ? 'forgot' : 'in');
  const [type, setType] = useState<AcctType | null>(TYPES.some((t) => t.id === preType) ? (preType as AcctType) : null);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  // หลังสมัคร / ล็อกอินแต่ยังไม่ยืนยันอีเมล: แสดงหน้าส่งอีเมลยืนยันซ้ำ
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cool, setCool] = useState(0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [line, setLine] = useState('');
  const [dorm, setDorm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  const switchMode = (m: 'in' | 'up' | 'forgot') => { setMode(m); setErr(''); setInfo(''); setSentTo(null); };
  const fix = emailFix(email);

  // ส่งอีเมลซ้ำได้ทุก 60 วินาที
  useEffect(() => {
    if (cool <= 0) return;
    const t = setTimeout(() => setCool(cool - 1), 1000);
    return () => clearTimeout(t);
  }, [cool]);

  const resend = async () => {
    if (!sentTo || cool > 0) return;
    setErr(''); setInfo('');
    const { error } = await createClient().auth.resend({ type: 'signup', email: sentTo, options: { emailRedirectTo: `${location.origin}${type ? afterSignup(type, next) : next}` } });
    if (error) return setErr(errText(error));
    setCool(60);
    setInfo('ส่งอีเมลยืนยันอีกครั้งแล้ว');
  };

  const forgot = async () => {
    if (!EMAIL_OK.test(email.trim())) return setErr('ใส่อีเมลที่ใช้สมัครให้ถูกต้องก่อน');
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/reset-password` });
    if (error) return setErr(errText(error));
    setCool(60);
    // ไม่บอกว่ามีบัญชีนี้หรือไม่ กันคนสุ่มเช็กอีเมลของคนอื่น
    setInfo(`ถ้ามีบัญชีของ ${email.trim()} ระบบส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว เช็กกล่องจดหมาย (และกล่องสแปม) ลิงก์ใช้ได้ 1 ชั่วโมง`);
  };

  const signIn = async () => {
    const { error } = await createClient().auth.signInWithPassword({ email, password: pw });
    if (error) {
      const m = error.message;
      if (m.includes('not confirmed')) { setSentTo(email.trim()); return setErr('ยังไม่ได้ยืนยันอีเมล กดลิงก์ในอีเมลก่อน หรือกดส่งอีเมลยืนยันอีกครั้งด้านล่าง'); }
      return setErr(m.includes('Invalid login') ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : errText(error));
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
    if (!EMAIL_OK.test(email.trim())) miss.push('อีเมลให้ถูกต้อง');
    if (pw.length < 8) miss.push('รหัสผ่านอย่างน้อย 8 ตัวอักษร');
    else if (pw !== pw2) miss.push('รหัสผ่านทั้ง 2 ช่องให้ตรงกัน');
    if (miss.length) return setErr('ยังขาด: ' + miss.join(', '));
    if (fix) return setErr(`อีเมลอาจพิมพ์ผิด หมายถึง ${fix} หรือเปล่า? ถ้าอีเมลผิด จะรับลิงก์ยืนยันและลิงก์ลืมรหัสผ่านไม่ได้`);
    const dest = afterSignup(t, next);
    const { data, error } = await createClient().auth.signUp({
      email: email.trim(), password: pw,
      options: {
        emailRedirectTo: `${location.origin}${dest}`,
        data: { account_type: t, nickname: name.trim(), phone: tel, line_id: line.trim(), ...(t === 'owner' ? { dorm_name: dorm.trim() } : {}) },
      },
    });
    if (error) return setErr(error.message.includes('already registered') ? 'อีเมลนี้สมัครแล้ว กรุณาเข้าสู่ระบบ' : errText(error));
    if (!data.session) { setCool(60); return setSentTo(email.trim()); }
    router.push(dest);
    router.refresh();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(''); setInfo('');
    if (mode === 'in' && pw.length < 8) return setErr('รหัสผ่านอย่างน้อย 8 ตัวอักษร');
    setBusy(true);
    try {
      await (mode === 'forgot' ? forgot() : mode === 'in' ? signIn() : signUp(type!));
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

  // หลังสมัคร: ให้เช็กอีเมล พร้อมปุ่มส่งซ้ำ / แก้อีเมล
  if (sentTo && mode === 'up') return (
    <div className="wrap"><div className="box auth">
      <h2 style={{ marginBottom: 6 }}>เช็กอีเมลเพื่อยืนยันบัญชี</h2>
      <p style={{ marginTop: 0 }}>ระบบส่งลิงก์ยืนยันไปที่ <b>{sentTo}</b> แล้ว กดลิงก์ในอีเมลเพื่อเปิดใช้บัญชี
        {type && type !== 'seeker' ? ' แล้วระบบจะพาไปยืนยันตัวตนต่อ' : ''}</p>
      <ul className="note" style={{ paddingLeft: 18 }}>
        <li>ไม่เจอ? ดูในกล่องสแปมหรือโปรโมชัน</li>
        <li>ยืนยันอีเมลแล้ว ถ้าวันหลังลืมรหัสผ่าน ขอรหัสใหม่ทางอีเมลนี้ได้</li>
      </ul>
      {err && <div className="err">{err}</div>}
      {info && <div className="okmsg">{info}</div>}
      <button type="button" className="btn sec" style={{ width: '100%', marginTop: 8 }} disabled={cool > 0} onClick={resend}>
        {cool > 0 ? `ส่งอีเมลอีกครั้งได้ใน ${cool} วินาที` : 'ส่งอีเมลยืนยันอีกครั้ง'}
      </button>
      <p className="note" style={{ marginTop: 12 }}>อีเมลผิด? <button type="button" className="linkbtn" onClick={() => { setSentTo(null); setPw(''); setPw2(''); setInfo(''); }}>กลับไปแก้แล้วสมัครใหม่</button>
        {' · '}<button type="button" className="linkbtn" onClick={() => switchMode('in')}>ไปหน้าเข้าสู่ระบบ</button></p>
    </div></div>
  );

  // ลืมรหัสผ่าน
  if (mode === 'forgot') return (
    <div className="wrap"><div className="box auth">
      <h2 style={{ marginBottom: 6 }}>ลืมรหัสผ่าน</h2>
      <p className="note" style={{ marginTop: 0 }}>ใส่อีเมลที่ใช้สมัคร ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ให้</p>
      <form onSubmit={submit} noValidate>
        <label htmlFor="femail">อีเมล</label>
        <input id="femail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {fix && <div className="note">หมายถึง <button type="button" className="linkbtn" onClick={() => setEmail(fix)}>{fix}</button> หรือเปล่า?</div>}
        {err && <div className="err">{err}</div>}
        {info && <div className="okmsg">{info}</div>}
        <button className="btn" disabled={busy || cool > 0} style={{ width: '100%', marginTop: 14 }}>
          {busy ? 'กำลังส่ง...' : cool > 0 ? `ขอลิงก์ใหม่ได้ใน ${cool} วินาที` : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}
        </button>
      </form>
      <p className="note" style={{ marginTop: 12 }}><button type="button" className="linkbtn" onClick={() => switchMode('in')}>กลับไปเข้าสู่ระบบ</button>
        {' · '}สมัครด้วยอีเมลที่ใช้ไม่ได้แล้ว? <a href="/support">แจ้งทีมงาน</a></p>
    </div></div>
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
        {fix && <div className="note">หมายถึง <button type="button" className="linkbtn" onClick={() => setEmail(fix)}>{fix}</button> หรือเปล่า?</div>}
        {mode === 'up' && <p className="note" style={{ marginTop: 4 }}>ใช้อีเมลที่เปิดอ่านได้จริง ระบบส่งลิงก์ยืนยันไปที่นี่ และใช้กู้รหัสผ่านถ้าลืม</p>}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10 }}>
          <label htmlFor="pw" style={{ margin: 0 }}>รหัสผ่าน {mode === 'up' && <em>*</em>}</label>
          {mode === 'in' && <button type="button" className="linkbtn" style={{ fontSize: 13 }} onClick={() => switchMode('forgot')}>ลืมรหัสผ่าน?</button>}
        </div>
        <div className="pw-wrap">
          <input id="pw" type={showPw ? 'text' : 'password'} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required value={pw} onChange={(e) => setPw(e.target.value)}
            placeholder={mode === 'up' ? 'อย่างน้อย 8 ตัวอักษร' : undefined} />
          <button type="button" className="pw-eye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>{showPw ? 'ซ่อน' : 'แสดง'}</button>
        </div>
        {mode === 'up' && <>
          <label htmlFor="pw2" style={{ marginTop: 10 }}>พิมพ์รหัสผ่านอีกครั้ง <em>*</em></label>
          <input id="pw2" type={showPw ? 'text' : 'password'} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          {pw2 && pw !== pw2 && <div className="note" style={{ color: '#d13c2f' }}>รหัสผ่านยังไม่ตรงกัน</div>}
        </>}
        {err && <div className="err">{err}</div>}
        {info && <div className="okmsg">{info}</div>}
        {mode === 'in' && sentTo && (
          <button type="button" className="btn sec" style={{ width: '100%', marginTop: 6 }} disabled={cool > 0} onClick={resend}>
            {cool > 0 ? `ส่งอีเมลอีกครั้งได้ใน ${cool} วินาที` : 'ส่งอีเมลยืนยันอีกครั้ง'}
          </button>
        )}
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
