'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { REVIEW_REPORT_REASONS, type ReviewReportReason } from '@/lib/moderation';
import { REVIEW_REPORT_EN } from '@/lib/i18n';
import { useT } from '@/components/site/LangProvider';

/**
 * ปุ่มรายงานรีวิว (แบบเดียวกับ ReportPost): เรื่องเข้าคิวแอดมินแท็บรีวิว ไม่ซ่อนอัตโนมัติ
 * ผู้เขียนรีวิวไม่เห็นว่าใครรายงาน · ฐานข้อมูลตรวจซ้ำ (รีวิวตัวเอง/รายงานซ้ำ/วันละ 10 ครั้ง)
 */
/** next = หน้าที่กลับมาหลังเข้าสู่ระบบ (หน้าโปรไฟล์ /u/... หรือหน้าประกาศ /p/...) */
export default function ReportReview({ reviewId, next, loggedIn }: { reviewId: number; next: string; loggedIn: boolean }) {
  const { lang, t } = useT();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReviewReportReason | ''>('');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  if (done) return <p className="note">{t('ส่งรายงานแล้ว ขอบคุณที่ช่วยแจ้ง ทีมงานจะตรวจภายใน 24 ชม.', 'Report sent. Thanks! Our team will review it within 24 hours.')}</p>;
  if (!loggedIn) return <p className="note rv-rep"><Link href={`/login?next=${encodeURIComponent(next)}`}>{t('เข้าสู่ระบบ', 'Log in')}</Link> {t('แล้วรายงานรีวิวนี้ได้', 'to report this review')}</p>;
  if (!open) return <p className="note rv-rep"><button type="button" className="linkbtn" onClick={() => setOpen(true)}>{t('รายงานรีวิวนี้', 'Report this review')}</button></p>;

  const send = async () => {
    if (!reason) return setErr(t('เลือกเหตุผลก่อน', 'Choose a reason first'));
    if (reason === 'other' && !detail.trim()) return setErr(t('เลือก "อื่นๆ" ต้องเขียนรายละเอียดด้วย', 'Please add details when choosing "Other"'));
    setBusy(true); setErr('');
    const { error } = await createClient().rpc('report_review', { p_review_id: reviewId, p_reason: reason, p_detail: detail });
    setBusy(false);
    if (error) setErr(errText(error, lang)); else setDone(true);
  };

  const did = `rvdetail${reviewId}`;
  return (
    <div className="report-box">
      <h3>{t('รายงานรีวิวนี้', 'Report this review')}</h3>
      <p className="note" style={{ marginTop: 0 }}>{t('ผู้เขียนรีวิวจะไม่รู้ว่าใครเป็นคนรายงาน', 'The reviewer will not know who reported it.')}</p>
      <div className="report-reasons" role="radiogroup" aria-label={t('เหตุผลที่รายงาน', 'Reason for report')}>
        {Object.entries(REVIEW_REPORT_REASONS).map(([k, n]) => (
          <label key={k} className="chk"><input type="radio" name={`rvr${reviewId}`} checked={reason === k} onChange={() => setReason(k as ReviewReportReason)} /> {lang === 'en' ? REVIEW_REPORT_EN[k as ReviewReportReason] : n}</label>
        ))}
      </div>
      <label htmlFor={did} style={{ marginTop: 8 }}>{t('รายละเอียด', 'Details')}{reason === 'other' ? t(' (ต้องกรอก)', ' (required)') : t(' (ถ้ามี)', ' (optional)')}</label>
      <textarea id={did} rows={3} maxLength={500} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder={t('เช่น รีวิวนี้มีลิงก์เว็บพนัน', 'e.g. this review links to a gambling site')} />
      <div className="note" style={{ textAlign: 'right', margin: '2px 0 0' }}>{detail.length}/500</div>
      {err && <div className="err">{err}</div>}
      <div className="adm-act" style={{ marginTop: 8 }}>
        <button type="button" className="btn" disabled={busy} onClick={send}>{busy ? t('กำลังส่ง...', 'Sending...') : t('ส่งรายงาน', 'Send report')}</button>
        <button type="button" className="btn sec" onClick={() => setOpen(false)}>{t('ยกเลิก', 'Cancel')}</button>
      </div>
    </div>
  );
}
