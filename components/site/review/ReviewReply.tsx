'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshListings } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import { useT } from '@/components/site/LangProvider';
import { ContactWarn } from '@/components/site/PostFields';
import { fmtTimeL } from '@/lib/i18n';

/** isOwner = ผู้ใช้คนนี้คือคนที่ถูกรีวิว (ตอบได้) */
type Props = { reviewId: number; reply: string | null; replyAt: string | null; isOwner: boolean };

/**
 * คำตอบจากผู้ลงประกาศใต้รีวิว · ทุกคนเห็นคำตอบ
 * คนที่ถูกรีวิวเห็นปุ่มตอบกลับ / แก้ไข / ลบ (ฐานข้อมูลตรวจสิทธิ์ซ้ำใน reply_review)
 */
export default function ReviewReply({ reviewId, reply, replyAt, isOwner }: Props) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(reply ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const save = async (body: string) => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('reply_review', { p_review_id: reviewId, p_body: body });
    setBusy(false);
    if (error) return setErr(errText(error, lang));
    setEdit(false);
    void refreshListings().catch(() => {}).finally(() => router.refresh());
  };

  if (edit) return (
    <div className="rv-reply form">
      <label htmlFor={`rr${reviewId}`} className="sr-only">{t('ตอบกลับรีวิว', 'Reply to review')}</label>
      <textarea id={`rr${reviewId}`} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} autoFocus
        placeholder={t('ขอบคุณลูกค้า ชี้แจง หรือบอกสิ่งที่ปรับปรุงแล้ว', 'Thank the customer, clarify, or say what you have improved')} />
      <div className="note" style={{ textAlign: 'right', margin: '2px 0 0' }}>{text.length}/1000 · {t('ห้ามใส่เบอร์โทรหรือ LINE', 'No phone numbers or LINE IDs')}</div>
      <ContactWarn text={text} review />
      {err && <div className="err">{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button type="button" className="btn sec" disabled={busy} onClick={() => { setEdit(false); setText(reply ?? ''); setErr(''); }}>{t('ยกเลิก', 'Cancel')}</button>
        <button type="button" className="btn" disabled={busy || !text.trim()} onClick={() => save(text)}>{busy ? t('กำลังส่ง...', 'Sending...') : reply ? t('บันทึกคำตอบ', 'Save reply') : t('ส่งคำตอบ', 'Post reply')}</button>
      </div>
    </div>
  );

  if (!reply) return isOwner ? (
    <button type="button" className="linkbtn rv-reply-btn" onClick={() => setEdit(true)}>{t('ตอบกลับรีวิวนี้', 'Reply to this review')}</button>
  ) : null;

  return (
    <div className="rv-reply">
      <div className="rr-h"><b>{t('ตอบกลับจากผู้ลงประกาศ', 'Reply from the poster')}</b>
        {replyAt && <span className="note" style={{ margin: 0 }}>{fmtTimeL(lang, replyAt)}</span>}
        {isOwner && <span className="rr-act">
          <button type="button" className="linkbtn" disabled={busy} onClick={() => setEdit(true)}>{t('แก้ไข', 'Edit')}</button>
          <button type="button" className="linkbtn" disabled={busy}
            onClick={() => confirm(t('ลบคำตอบนี้?', 'Delete this reply?')) && save('')}>{t('ลบ', 'Delete')}</button>
        </span>}
      </div>
      <p>{reply}</p>
      {err && <div className="err">{err}</div>}
    </div>
  );
}
