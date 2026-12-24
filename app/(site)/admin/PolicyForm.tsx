'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshAll } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import { Policy } from '@/lib/md';
import { PRIVACY_DEFAULT } from '@/lib/privacy-default';
import { TERMS_DEFAULT } from '@/lib/terms-default';

const PAGES = {
  privacy: { def: PRIVACY_DEFAULT, href: '/privacy', name: 'นโยบาย' },
  terms: { def: TERMS_DEFAULT, href: '/terms', name: 'เงื่อนไขการใช้งาน' },
} as const;
/** ตรงกับ admin_save_page ในฐานข้อมูล */
const MAX = 100_000;

/** แอดมินแก้ข้อความหน้านโยบายความเป็นส่วนตัว / เงื่อนไขการใช้งาน พร้อมดูตัวอย่างก่อนบันทึก */
export default function PolicyForm({ body, custom, page = 'privacy' }: { body: string; custom: boolean; page?: keyof typeof PAGES }) {
  const cfg = PAGES[page];
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [text, setText] = useState(body);
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const save = async (v: string) => {
    setBusy(true); setErr(''); setMsg('');
    const { error } = await sb.rpc('admin_save_page', { p_key: page, p_body: v });
    setBusy(false);
    if (error) return setErr(errText(error));
    setMsg(v ? `บันทึกแล้ว หน้า${cfg.name}อัปเดตทันที` : 'กลับไปใช้ข้อความเริ่มต้นแล้ว');
    await refreshAll().catch(() => {}); router.refresh();
  };
  const reset = () => {
    if (!window.confirm('ล้างข้อความที่แก้ไว้ แล้วกลับไปใช้ข้อความเริ่มต้น? (ข้อความเดิมเก็บไว้ในประวัติแอดมิน)')) return;
    setText(cfg.def);
    save('');
  };

  return (
    <>
      <div className="howto"><b>วิธีเขียน</b><ol>
        <li><code>## หัวข้อ</code> = ปุ่มสีฟ้าที่ย่อไว้ 1 ปุ่ม · ข้อความก่อน ## แรกแสดงเลยไม่ย่อ</li>
        <li><code>### หัวข้อย่อย</code> · <code>- รายการ</code> · <code>**ตัวหนา**</code> · <code>[ข้อความ](/support)</code> = ลิงก์</li>
        <li>ตาราง: <code>| หัว | หัว |</code> แล้วบรรทัดถัดไป <code>|---|---|</code> แล้วตามด้วยแถว</li>
      </ol></div>
      <div className="seg" role="tablist" style={{ marginBottom: 10 }}>
        <button type="button" className={view === 'edit' ? 'on' : ''} onClick={() => setView('edit')}>แก้ข้อความ</button>
        <button type="button" className={view === 'preview' ? 'on' : ''} onClick={() => setView('preview')}>ดูตัวอย่าง</button>
      </div>
      {view === 'edit'
        ? <textarea aria-label={`ข้อความ${cfg.name}`} value={text} onChange={(e) => setText(e.target.value)} rows={24} style={{ width: '100%', fontFamily: 'inherit', fontSize: 14 }} />
        : <div className="privacy"><Policy src={text} /></div>}
      <p className="note"><span style={text.length > MAX ? { color: '#d13c2f', fontWeight: 700 } : undefined}>{text.length.toLocaleString()} / {MAX.toLocaleString()} ตัวอักษร{text.length > MAX ? ' ยาวเกินไป บันทึกไม่ได้' : ''}</span> · {custom ? 'ตอนนี้ใช้ข้อความที่แอดมินแก้' : 'ตอนนี้ใช้ข้อความเริ่มต้น'}</p>
      {err && <div className="err">{err}</div>}
      {msg && <div className="okmsg">{msg}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button className="btn" disabled={busy || !text.trim() || text === body || text.length > MAX} onClick={() => save(text)}>{busy ? 'กำลังบันทึก...' : 'บันทึก'}</button>
        <a className="btn sec" href={cfg.href} target="_blank">เปิดหน้า{cfg.name}</a>
        {custom && <button className="btn sec" disabled={busy} onClick={reset}>คืนค่าเริ่มต้น</button>}
      </div>
    </>
  );
}
