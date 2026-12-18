'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { safeNext } from '@/lib/safe-next';
import { useT } from '@/components/site/LangProvider';

type AcctType = 'seeker' | 'owner' | 'resale';
type P = { id: string; account_type: AcctType | null; nickname: string | null; phone: string | null; line_id: string | null; dorm_name: string | null; verify_status: string; role: string };

const TYPE_TH: Record<AcctType, [string, string]> = { seeker: ['หาห้อง', 'Find a room'], owner: ['เจ้าของหอ/บ้านเช่า', 'Dorm/house owner'], resale: ['ขายต่อสัญญา', 'Sell my lease'] };

/** หลังล็อกอิน Google: กรอกข้อมูลที่ยังขาด → หาห้องกลับไปหน้าที่มา · คนลงประกาศไปยืนยันตัวตนต่อ */
function Welcome() {
  const router = useRouter();
  const sp = useSearchParams();
  const sb = useMemo(() => createClient(), []);
  const { lang, t: tx } = useT();
  const next = safeNext(sp.get('next'));
  const typeParam = sp.get('type') as AcctType | null;
  const [me, setMe] = useState<P | null>(null);
  const [email, setEmail] = useState('');
  const [type, setType] = useState<AcctType>('seeker');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [line, setLine] = useState('');
  const [dorm, setDorm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const dest = (t: AcctType | null, verified: string) =>
    (t === 'owner' || t === 'resale') && verified !== 'approved' ? `/verify?kind=${t === 'owner' ? 'rent' : 'resale'}` : next;

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return router.replace('/login');
      setEmail(user.email ?? '');
      const { data } = await sb.from('profiles').select('id,account_type,nickname,phone,line_id,dorm_name,verify_status,role').eq('id', user.id).single();
      const p = data as P;
      const t = (['seeker', 'owner', 'resale'].includes(typeParam ?? '') ? typeParam : p.account_type) as AcctType | null;
      const complete = !!(p.account_type && p.nickname && p.phone && p.line_id);
      // ข้อมูลครบแล้ว และไม่ได้มาสมัครเป็นประเภทใหม่ → ไปต่อเลย
      if (p.role === 'admin' || (complete && (!typeParam || typeParam === p.account_type))) {
        router.replace(dest(p.account_type, p.verify_status));
        router.refresh();
        return;
      }
      setMe(p);
      setType(t ?? 'seeker');
      setName(p.nickname ?? (user.user_metadata?.full_name as string) ?? '');
      setPhone(p.phone ?? ''); setLine(p.line_id ?? ''); setDorm(p.dorm_name ?? '');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!me) return <div className="wrap form"><p className="note">{tx('กำลังโหลด...', 'Loading...')}</p></div>;
  const seller = type === 'owner' || type === 'resale';

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const tel = phone.replace(/[^0-9]/g, '');
    const miss = [];
    if (!name.trim()) miss.push(seller ? tx('ชื่อ-นามสกุล', 'full name') : tx('ชื่อเล่น', 'nickname'));
    if (type === 'owner' && !dorm.trim()) miss.push(tx('ชื่อหอพัก/บ้านเช่า', 'dorm or house name'));
    if (!/^0\d{8,9}$/.test(tel)) miss.push(tx('เบอร์โทร (ตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0)', 'phone (9–10 digits starting with 0)'));
    if (!line.trim()) miss.push('LINE ID');
    if (miss.length) return setErr(tx('ยังขาด: ', 'Missing: ') + miss.join(', '));
    setBusy(true); setErr('');
    const { error } = await sb.from('profiles').update({
      account_type: type, nickname: name.trim().slice(0, 120), phone: tel, line_id: line.trim().slice(0, 50),
      dorm_name: type === 'owner' ? dorm.trim().slice(0, 120) : me.dorm_name,
    }).eq('id', me.id);
    setBusy(false);
    if (error) return setErr(errText(error));
    router.replace(dest(type, me.verify_status));
    router.refresh();
  };

  return (
    <div className="wrap"><div className="box auth">
      <h2 style={{ marginBottom: 4 }}>{tx('ข้อมูลบัญชี', 'Account details')}</h2>
      <p className="note" style={{ marginTop: 0 }}>{tx(`เข้าสู่ระบบด้วย ${email} แล้ว กรอกอีกนิดก็ใช้งานได้`, `Logged in as ${email}. A few more details and you're set.`)}</p>
      <form onSubmit={save} noValidate>
        <label>{tx('ใช้หอชัวร์เพื่อ', 'I want to')}</label>
        <div className="seg">
          {(Object.keys(TYPE_TH) as AcctType[]).map((t) => (
            <button key={t} type="button" className={type === t ? 'on' : undefined} onClick={() => setType(t)}>{lang === 'en' ? TYPE_TH[t][1] : TYPE_TH[t][0]}</button>
          ))}
        </div>
        <label htmlFor="wname">{seller ? tx('ชื่อ-นามสกุล', 'Full name') : tx('ชื่อเล่น', 'Nickname')} <em>*</em></label>
        <input id="wname" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={seller ? tx('ตามบัตรประชาชน ใช้ตอนยืนยันตัวตน', 'As on your ID card, used for verification') : tx('ให้เจ้าของหอเรียกได้', 'What the owner can call you')} />
        {type === 'owner' && <>
          <label htmlFor="wdorm" style={{ marginTop: 10 }}>{tx('ชื่อหอพัก/บ้านเช่า', 'Dorm or house name')} <em>*</em></label>
          <input id="wdorm" maxLength={120} value={dorm} onChange={(e) => setDorm(e.target.value)} />
        </>}
        <div className="grid2" style={{ marginTop: 10, marginBottom: 0 }}>
          <div><label htmlFor="wphone">{tx('เบอร์โทร', 'Phone')} <em>*</em></label>
            <input id="wphone" type="tel" inputMode="tel" autoComplete="tel" maxLength={15} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08xxxxxxxx" /></div>
          <div><label htmlFor="wline">LINE ID <em>*</em></label>
            <input id="wline" maxLength={50} value={line} onChange={(e) => setLine(e.target.value)} /></div>
        </div>
        <p className="note" style={{ marginTop: 6 }}>
          {seller ? tx('ลงประกาศฟรี ผู้จองชำระค่าจองแล้ว ทั้งสองฝ่ายเห็นเบอร์และ LINE ของกัน', 'Posting is free. Once a booker pays the fee, you both see each other\'s phone and LINE.') : tx('เบอร์และ LINE ส่งให้เจ้าของโพสต์เฉพาะห้องที่คุณจองและชำระค่าจองแล้ว', 'Your phone and LINE are shared only with posters of rooms you booked and paid for.')}
        </p>
        {err && <div className="err">{err}</div>}
        <button className="btn" disabled={busy} style={{ width: '100%', marginTop: 12 }}>
          {busy ? tx('กำลังบันทึก...', 'Saving...') : seller && me.verify_status !== 'approved' ? tx('บันทึกแล้วไปยืนยันตัวตน', 'Save and verify identity') : tx('เริ่มใช้งาน', 'Get started')}
        </button>
      </form>
      {seller && me.verify_status !== 'approved' && (
        <p className="note" style={{ marginTop: 12 }}>{tx('ขั้นต่อไป: ยืนยันตัวตน → ทีมงานอนุมัติภายใน 24 ชม. → เชื่อม LINE เพื่อรับแจ้งเตือนเมื่อมีคนสนใจห้อง', 'Next: verify your identity → our team approves within 24 h → connect LINE to get alerts when someone is interested')}</p>
      )}
    </div></div>
  );
}

export default function WelcomePage() {
  return <Suspense><Welcome /></Suspense>;
}
