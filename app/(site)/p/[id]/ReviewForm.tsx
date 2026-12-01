'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

type Mine = { stars: number; body: string; hidden: boolean } | null;
type Props = { postId: number; loggedIn: boolean; isOwner: boolean; customer: boolean; mine: Mine };

const WORD = ['', 'แย่มาก', 'ไม่ค่อยดี', 'พอใช้', 'ดี', 'ดีมาก'];

/** ให้ดาว 1–5 แบบกดเลือก (ใช้คีย์บอร์ดได้) */
function StarPick({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  const [hover, setHover] = useState(0);
  const show = hover || value;
  return (
    <div className={`starpick${disabled ? ' off' : ''}`} role="radiogroup" aria-label="ให้คะแนน" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} ดาว`} disabled={disabled}
          className={n <= show ? 'on' : undefined} onMouseEnter={() => !disabled && setHover(n)} onClick={() => onChange(n)}>★</button>
      ))}
      <span className="note" style={{ margin: '0 0 0 8px' }}>{show ? WORD[show] : disabled ? '' : 'แตะดาวเพื่อให้คะแนน'}</span>
    </div>
  );
}

/**
 * เขียนรีวิว: เฉพาะลูกค้าที่เคยจองและชำระค่าจองในโพสต์นี้ (ฐานข้อมูลตรวจซ้ำ)
 * คนอื่นเห็นดาวแบบกดไม่ได้ พร้อมบอกเหตุผล
 */
export default function ReviewForm({ postId, loggedIn, isOwner, customer, mine }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [edit, setEdit] = useState(!mine);
  const [stars, setStars] = useState(mine?.stars ?? 0);
  const [body, setBody] = useState(mine?.body ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  if (isOwner) return null;
  if (!customer) return (
    <div className="revform locked">
      <StarPick value={0} onChange={() => {}} disabled />
      <p className="note" style={{ margin: '6px 0 0' }}>
        {loggedIn ? 'รีวิวได้เฉพาะลูกค้าที่เคยจองและชำระค่าจองห้องในประกาศนี้ผ่านเว็บ'
          : <>รีวิวได้เฉพาะลูกค้าที่เคยจองผ่านเว็บ <Link href={`/login?next=/p/${postId}`}>เข้าสู่ระบบ</Link></>}
      </p>
    </div>
  );

  if (!edit && mine) return (
    <div className="revform">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
        <b>รีวิวของคุณ</b><button type="button" className="linkbtn" onClick={() => setEdit(true)}>แก้ไข</button>
      </div>
      <div className="stars">{'★'.repeat(mine.stars)}<span className="dim">{'★'.repeat(5 - mine.stars)}</span></div>
      <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{mine.body}</p>
      {mine.hidden && <p className="note">รีวิวนี้ถูกทีมงานซ่อน คนอื่นมองไม่เห็น</p>}
      {done && <div className="alert ok">ขอบคุณสำหรับรีวิว</div>}
    </div>
  );

  const send = async () => {
    if (!stars) return setErr('แตะดาวเพื่อให้คะแนนก่อน');
    if (!body.trim()) return setErr('เขียนรีวิวสั้นๆ ก่อนส่ง');
    setBusy(true); setErr('');
    const { error } = await sb.rpc('submit_review', { p_post_id: postId, p_stars: stars, p_body: body });
    setBusy(false);
    if (error) return setErr(errText(error));
    setEdit(false); setDone(true);
    router.refresh();
  };

  return (
    <div className="revform" id="review">
      <b>{mine ? 'แก้ไขรีวิวของคุณ' : 'เขียนรีวิว'}</b> <span className="pill ok">คุณเคยจองที่นี่</span>
      <StarPick value={stars} onChange={(n) => { setStars(n); setErr(''); }} />
      <label htmlFor="rvb" className="sr-only">ข้อความรีวิว</label>
      <textarea id="rvb" rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)}
        placeholder="เล่าประสบการณ์ เช่น ห้องตรงกับรูปไหม เจ้าของหอเป็นยังไง ความสะอาด ความปลอดภัย" />
      <div className="note" style={{ textAlign: 'right', margin: '2px 0 0' }}>{body.length}/1000 · ห้ามใส่เบอร์โทรหรือ LINE</div>
      {err && <div className="err">{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        {mine && <button type="button" className="btn sec" onClick={() => { setEdit(false); setErr(''); }}>ยกเลิก</button>}
        <button type="button" className="btn" disabled={busy} onClick={send}>{busy ? 'กำลังส่ง...' : mine ? 'บันทึกรีวิว' : 'ส่งรีวิว'}</button>
      </div>
    </div>
  );
}
