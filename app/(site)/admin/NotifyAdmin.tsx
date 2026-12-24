'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

const KINDS = { news: 'ข่าวสาร', update: 'อัปเดตเว็บ', admin: 'ประกาศจากทีมงาน' } as const;
const AUD = { all: 'ทุกบัญชี', seeker: 'ผู้หาห้อง', seller: 'ผู้ลงประกาศ + เจ้าของหอ (ยืนยันตัวตนแล้ว)' } as const;

/** แอดมินส่งแจ้งเตือนขึ้นกระดิ่ง: เลือกประเภท/กลุ่ม → ดูตัวอย่าง → ยืนยันส่ง */
export function NotifySend() {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [kind, setKind] = useState<keyof typeof KINDS>('news');
  const [aud, setAud] = useState<keyof typeof AUD>('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');

  const send = async () => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('admin_send_notification', { p_kind: kind, p_title: title, p_body: body, p_link: link, p_audience: aud, p_user: null });
    setBusy(false);
    if (error) return setErr(errText(error));
    setDone(`ส่งถึง${AUD[aud]}แล้ว ขึ้นที่กระดิ่งของทุกคนในกลุ่มทันที`);
    setTitle(''); setBody(''); setLink(''); setConfirm(false);
    router.refresh();
  };

  return (
    <div>
      {done && <div className="alert ok">{done}</div>}
      <div className="grid2">
        <div><label htmlFor="nk">ประเภท</label>
          <select id="nk" value={kind} onChange={(e) => { setKind(e.target.value as keyof typeof KINDS); setConfirm(false); }}>
            {Object.entries(KINDS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
        <div><label htmlFor="na">ส่งถึง</label>
          <select id="na" value={aud} onChange={(e) => { setAud(e.target.value as keyof typeof AUD); setConfirm(false); }}>
            {Object.entries(AUD).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
      </div>
      <label htmlFor="nt" style={{ marginTop: 10 }}>หัวข้อ <em>*</em></label>
      <input id="nt" maxLength={120} value={title} onChange={(e) => { setTitle(e.target.value); setConfirm(false); setDone(''); }} placeholder="เช่น เปิดให้จองหอเทอม 1/2570 แล้ว" />
      <label htmlFor="nb" style={{ marginTop: 10 }}>รายละเอียด</label>
      <textarea id="nb" rows={3} maxLength={1000} value={body} onChange={(e) => { setBody(e.target.value); setConfirm(false); }} />
      <label htmlFor="nl" style={{ marginTop: 10 }}>ลิงก์ในเว็บ (ไม่ใส่ก็ได้)</label>
      <input id="nl" maxLength={300} value={link} onChange={(e) => { setLink(e.target.value); setConfirm(false); }} placeholder="/?kind=rent หรือ /post/new" />
      {title.trim() && <>
        <div className="note" style={{ margin: '12px 0 4px' }}>ตัวอย่างที่ผู้ใช้จะเห็นในกระดิ่ง</div>
        <ul className="bell-l" style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 4 }}><li className="new"><div>
          <span className={`bn-i k-${kind}`}>!</span>
          <span className="bn-t"><b>{title}</b>{body && <span>{body}</span>}<small>{KINDS[kind]} · เมื่อกี้</small></span>
        </div></li></ul>
      </>}
      {err && <div className="err">{err}</div>}
      {!confirm
        ? <button className="btn" style={{ marginTop: 12 }} disabled={!title.trim()} onClick={() => setConfirm(true)}>ส่งแจ้งเตือน</button>
        : <div className="alert" style={{ marginTop: 12 }}>ส่ง &quot;{title}&quot; ถึง<b>{AUD[aud]}</b>? ลบทีหลังได้ แต่คนที่เปิดอ่านไปแล้วจะเห็นแล้ว
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button className="btn" disabled={busy} onClick={send}>{busy ? 'กำลังส่ง...' : 'ยืนยันส่ง'}</button>
              <button className="btn sec" onClick={() => setConfirm(false)}>แก้ไขต่อ</button>
            </div></div>}
    </div>
  );
}

export function NotifyDelete({ id }: { id: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const del = async () => {
    if (!window.confirm('ลบแจ้งเตือนนี้ออกจากกระดิ่งของทุกคน?')) return;
    setBusy(true); setErr('');
    const { error } = await createClient().rpc('admin_delete_notification', { p_id: id });
    setBusy(false);
    if (error) return setErr(errText(error));
    router.refresh();
  };
  return <span><button className="btn sec" disabled={busy} onClick={del}>ลบ</button>{err && <span className="err">{err}</span>}</span>;
}
