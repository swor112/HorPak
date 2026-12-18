'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import LineConnect from '@/components/site/LineConnect';
import { useT } from '@/components/site/LangProvider';

type AcctType = 'seeker' | 'owner' | 'resale';
type P = {
  id: string; account_type: AcctType | null; nickname: string | null; phone: string | null; line_id: string | null; dorm_name: string | null;
  verified_name: string | null; verify_status: string; line_user_id: string | null; line_friend: boolean;
};
const TYPE_TH: Record<AcctType, [string, string]> = { seeker: ['หาห้อง', 'Find a room'], owner: ['เจ้าของหอ/บ้านเช่า', 'Dorm/house owner'], resale: ['ขายต่อสัญญา', 'Sell my lease'] };
const VS: Record<string, [string, string]> = { none: ['ยังไม่ยืนยัน', 'Not verified'], pending: ['รอทีมงานตรวจ', 'Waiting for review'], approved: ['ผ่านแล้ว', 'Verified'], rejected: ['ไม่ผ่าน', 'Rejected'] };

/** ข้อมูลของฉัน: แก้ชื่อเล่น เบอร์ LINE ID ชื่อหอ ประเภทบัญชี · ชื่อตามบัตรแก้ได้โดยทีมงานเท่านั้น */
export default function AccountPage() {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t: tx } = useT();
  const [me, setMe] = useState<P | null>(null);
  const [email, setEmail] = useState('');
  const [f, setF] = useState({ type: 'seeker' as AcctType, name: '', phone: '', line: '', dorm: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return router.replace('/login?next=/account');
      setEmail(user.email ?? '');
      const { data } = await sb.from('profiles')
        .select('id,account_type,nickname,phone,line_id,dorm_name,verified_name,verify_status,line_user_id,line_friend').eq('id', user.id).single();
      const p = data as P;
      setMe(p);
      setF({ type: p.account_type ?? 'seeker', name: p.nickname ?? '', phone: p.phone ?? '', line: p.line_id ?? '', dorm: p.dorm_name ?? '' });
    })();
  }, [sb, router]);

  if (!me) return <div className="wrap form"><p className="note">{tx('กำลังโหลด...', 'Loading...')}</p></div>;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setOk(false); setErr(''); };
  const seller = f.type === 'owner' || f.type === 'resale';

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const tel = f.phone.replace(/[^0-9]/g, '');
    const miss = [];
    if (!f.name.trim()) miss.push(tx('ชื่อเล่น', 'nickname'));
    if (!/^0\d{8,9}$/.test(tel)) miss.push(tx('เบอร์โทร (ตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0)', 'phone (9–10 digits starting with 0)'));
    if (!f.line.trim()) miss.push('LINE ID');
    if (miss.length) return setErr(tx('ยังขาด: ', 'Missing: ') + miss.join(', '));
    setBusy(true); setErr('');
    const { error } = await sb.from('profiles').update({
      account_type: f.type, nickname: f.name.trim(), phone: tel, line_id: f.line.trim(), dorm_name: f.dorm.trim() || null,
    }).eq('id', me.id);
    setBusy(false);
    if (error) return setErr(errText(error));
    setOk(true);
    router.refresh();
  };

  return (
    <div className="wrap form" style={{ maxWidth: 640 }}>
      <h1>{tx('ข้อมูลของฉัน', 'My profile')}</h1>
      <p className="note" style={{ marginBottom: 14 }}>{tx('เข้าสู่ระบบด้วย', 'Logged in as')} {email}</p>

      <form className="box" onSubmit={save} noValidate>
        <label>{tx('ใช้หอชัวร์เพื่อ', 'I want to')}</label>
        <div className="seg">
          {(Object.keys(TYPE_TH) as AcctType[]).map((t) => (
            <button key={t} type="button" className={f.type === t ? 'on' : undefined} onClick={() => { setF({ ...f, type: t }); setOk(false); }}>{lang === 'en' ? TYPE_TH[t][1] : TYPE_TH[t][0]}</button>
          ))}
        </div>
        <label htmlFor="aname">{tx('ชื่อเล่น', 'Nickname')} <em>*</em></label>
        <input id="aname" maxLength={120} value={f.name} onChange={set('name')} />
        <div className="grid2" style={{ marginTop: 10, marginBottom: 0 }}>
          <div><label htmlFor="aphone">{tx('เบอร์โทร', 'Phone')} <em>*</em></label>
            <input id="aphone" type="tel" inputMode="tel" autoComplete="tel" maxLength={15} value={f.phone} onChange={set('phone')} placeholder="08xxxxxxxx" /></div>
          <div><label htmlFor="aline">LINE ID <em>*</em></label>
            <input id="aline" maxLength={50} value={f.line} onChange={set('line')} /></div>
        </div>
        {f.type === 'owner' && <>
          <label htmlFor="adorm" style={{ marginTop: 10 }}>{tx('ชื่อหอพัก/บ้านเช่า', 'Dorm or house name')}</label>
          <input id="adorm" maxLength={120} value={f.dorm} onChange={set('dorm')} />
        </>}
        <p className="note">{seller ? tx('เบอร์และ LINE นี้คือช่องทางที่ลูกค้าจะติดต่อคุณหลังชำระค่าบริการครบ', 'Customers contact you on this phone and LINE after they pay') : tx('เบอร์และ LINE นี้ส่งให้ผู้ลงประกาศเฉพาะห้องที่คุณขอติดต่อ', 'This phone and LINE go only to posters of rooms you contact')} · {tx('ทุกการแก้ไขถูกบันทึกไว้', 'all edits are logged')}</p>
        {err && <div className="err">{err}</div>}
        {ok && <div className="okmsg">{tx('บันทึกแล้ว', 'Saved')}</div>}
        <button className="btn" disabled={busy} style={{ marginTop: 8 }}>{busy ? tx('กำลังบันทึก...', 'Saving...') : tx('บันทึก', 'Save')}</button>
      </form>

      <div className="box">
        <h2>{tx('การยืนยันตัวตน', 'Identity verification')}</h2>
        <table className="kv"><tbody>
          <tr><th>{tx('สถานะ', 'Status')}</th><td>{VS[me.verify_status] ? (lang === 'en' ? VS[me.verify_status][1] : VS[me.verify_status][0]) : me.verify_status}</td></tr>
          <tr><th>{tx('ชื่อตามบัตร', 'Name on ID')}</th><td>{me.verified_name ?? '-'}</td></tr>
        </tbody></table>
        <p className="note">{tx('ชื่อตามบัตรแก้เองไม่ได้ ถ้าสะกดผิดหรือเปลี่ยนชื่อ', 'You cannot edit the name on your ID yourself. If it is misspelled or changed,')} <Link href="/support">{tx('แจ้งทีมงาน', 'tell our team')}</Link> {tx('พร้อมเหตุผล', 'with the reason')}</p>
        {seller && me.verify_status !== 'approved' && me.verify_status !== 'pending' && (
          <Link className="btn sec" href={`/verify?kind=${f.type === 'resale' ? 'resale' : 'rent'}`} style={{ display: 'inline-flex', marginTop: 8 }}>{tx('ไปยืนยันตัวตน', 'Verify identity')}</Link>
        )}
      </div>

      {me.verify_status === 'approved' && <LineConnect linked={!!me.line_user_id} friend={me.line_friend} after="/account" />}
    </div>
  );
}
