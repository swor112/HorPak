'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshListings } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import { useT } from '@/components/site/LangProvider';
import { ContactWarn } from '@/components/site/PostFields';

type Mine = { stars: number; body: string; hidden: boolean } | null;
/** subjectId = ผู้ลงประกาศที่ถูกรีวิว · next = หน้าที่กลับมาหลังเข้าสู่ระบบ · isOwner = กำลังดูโปรไฟล์/ประกาศของตัวเอง */
type Props = { subjectId: string; next: string; loggedIn: boolean; isOwner: boolean; customer: boolean; mine: Mine };

const WORD = ['', 'แย่มาก', 'ไม่ค่อยดี', 'พอใช้', 'ดี', 'ดีมาก'];
const WORD_EN = ['', 'Very bad', 'Poor', 'Okay', 'Good', 'Excellent'];

/** ให้ดาว 1–5 แบบกดเลือก (ใช้คีย์บอร์ดได้) */
function StarPick({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  const [hover, setHover] = useState(0);
  const { lang, t } = useT();
  const show = hover || value;
  return (
    <div className={`starpick${disabled ? ' off' : ''}`} role="radiogroup" aria-label={t('ให้คะแนน', 'Rating')} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={t(`${n} ดาว`, `${n} star${n > 1 ? 's' : ''}`)} disabled={disabled}
          className={n <= show ? 'on' : undefined} onMouseEnter={() => !disabled && setHover(n)} onClick={() => onChange(n)}>★</button>
      ))}
      <span className="note" style={{ margin: '0 0 0 8px' }}>{show ? (lang === 'en' ? WORD_EN : WORD)[show] : disabled ? '' : t('แตะดาวเพื่อให้คะแนน', 'Tap a star to rate')}</span>
    </div>
  );
}

/**
 * เขียนรีวิวผู้ลงประกาศ: เฉพาะลูกค้าที่เคยจองและชำระค่าจองกับประกาศของคนนี้ (ฐานข้อมูลตรวจซ้ำ)
 * คนอื่นเห็นดาวแบบกดไม่ได้ พร้อมบอกเหตุผล
 */
export default function ReviewForm({ subjectId, next, loggedIn, isOwner, customer, mine }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const [edit, setEdit] = useState(!mine);
  const [stars, setStars] = useState(mine?.stars ?? 0);
  const [body, setBody] = useState(mine?.body ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // เพิ่งส่งสำเร็จ: แสดงรีวิวใหม่ทันที ไม่ต้องรอหน้าโหลดข้อมูลรอบใหม่
  const [sent, setSent] = useState<{ stars: number; body: string } | null>(null);
  const cur = sent ? { ...sent, hidden: !!mine?.hidden } : mine;

  if (isOwner) return null;
  if (!customer) return (
    <div className="revform locked">
      <StarPick value={0} onChange={() => {}} disabled />
      <p className="note" style={{ margin: '6px 0 0' }}>
        {loggedIn ? t('รีวิวได้เฉพาะลูกค้าที่เคยจองและชำระค่าจองกับผู้ลงประกาศคนนี้ผ่านเว็บ', 'Only customers who booked and paid with this poster through the site can review.')
          : <>{t('รีวิวได้เฉพาะลูกค้าที่เคยจองผ่านเว็บ', 'Only customers who booked through the site can review.')} <Link href={`/login?next=${encodeURIComponent(next)}`}>{t('เข้าสู่ระบบ', 'Log in')}</Link></>}
      </p>
    </div>
  );

  if (!edit && cur) return (
    <div className="revform">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
        <b>{t('รีวิวของคุณ', 'Your review')}</b><button type="button" className="linkbtn" onClick={() => setEdit(true)}>{t('แก้ไข', 'Edit')}</button>
      </div>
      <div className="stars">{'★'.repeat(cur.stars)}<span className="dim">{'★'.repeat(5 - cur.stars)}</span></div>
      <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{cur.body}</p>
      {cur.hidden && <p className="note">{t('รีวิวนี้ถูกทีมงานซ่อน คนอื่นมองไม่เห็น', 'Our team hid this review; others cannot see it.')}</p>}
      {sent && <div className="alert ok">{t('ขอบคุณสำหรับรีวิว', 'Thanks for your review')}</div>}
    </div>
  );

  const send = async () => {
    if (!stars) return setErr(t('แตะดาวเพื่อให้คะแนนก่อน', 'Tap a star to rate first'));
    if (!body.trim()) return setErr(t('เขียนรีวิวสั้นๆ ก่อนส่ง', 'Write a short review first'));
    setBusy(true); setErr('');
    const { error } = await sb.rpc('submit_user_review', { p_subject: subjectId, p_stars: stars, p_body: body });
    setBusy(false);
    if (error) return setErr(errText(error, lang));
    setSent({ stars, body: body.trim() }); setEdit(false);
    void refreshListings().catch(() => {}).finally(() => router.refresh());
  };

  return (
    <div className="revform" id="review">
      <b>{cur ? t('แก้ไขรีวิวของคุณ', 'Edit your review') : t('เขียนรีวิว', 'Write a review')}</b> <span className="pill ok">{t('คุณเคยจองกับผู้ลงประกาศคนนี้', 'You booked with this poster')}</span>
      <StarPick value={stars} onChange={(n) => { setStars(n); setErr(''); }} />
      <label htmlFor="rvb" className="sr-only">{t('ข้อความรีวิว', 'Review text')}</label>
      <textarea id="rvb" rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)}
        placeholder={t('เล่าประสบการณ์กับผู้ลงประกาศคนนี้ เช่น ตอบไว ห้องตรงกับรูปไหม ดูแลดีไหม คืนเงินประกันตรงไหม', 'Share your experience with this poster: quick replies, room matches the photos, good care, deposit returned fairly')} />
      <div className="note" style={{ textAlign: 'right', margin: '2px 0 0' }}>{body.length}/1000 · {t('ห้ามใส่เบอร์โทรหรือ LINE', 'No phone numbers or LINE IDs')}</div>
      <ContactWarn text={body} review />
      {err && <div className="err">{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        {cur && <button type="button" className="btn sec" onClick={() => { setStars(cur.stars); setBody(cur.body); setEdit(false); setErr(''); }}>{t('ยกเลิก', 'Cancel')}</button>}
        <button type="button" className="btn" disabled={busy} onClick={send}>{busy ? t('กำลังส่ง...', 'Sending...') : cur ? t('บันทึกรีวิว', 'Save review') : t('ส่งรีวิว', 'Post review')}</button>
      </div>
    </div>
  );
}
