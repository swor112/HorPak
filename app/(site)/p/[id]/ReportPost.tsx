'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { REPORT_REASONS, type ReportReason } from '@/lib/moderation';

/** ปุ่มรายงานประกาศ: เรื่องเข้าคิวให้ทีมงานตรวจ ผู้ลงประกาศไม่เห็นว่าใครรายงาน */
export default function ReportPost({ postId, loggedIn }: { postId: number; loggedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  if (done) return <p className="note">ส่งรายงานแล้ว ขอบคุณที่ช่วยแจ้ง ทีมงานจะตรวจภายใน 24 ชม.</p>;
  if (!loggedIn) return <p className="note">เจอประกาศแปลกๆ? <Link href={`/login?next=/p/${postId}`}>เข้าสู่ระบบ</Link> แล้วรายงานได้</p>;
  if (!open) return <p className="note">เจอประกาศแปลกๆ? <button type="button" className="linkbtn" onClick={() => setOpen(true)}>รายงานประกาศนี้</button></p>;

  const send = async () => {
    if (!reason) return setErr('เลือกเหตุผลก่อน');
    setBusy(true); setErr('');
    const { error } = await createClient().rpc('report_post', { p_post_id: postId, p_reason: reason, p_detail: detail });
    setBusy(false);
    if (error) setErr(errText(error)); else setDone(true);
  };

  return (
    <div className="report-box">
      <h3>รายงานประกาศนี้</h3>
      <p className="note" style={{ marginTop: 0 }}>ผู้ลงประกาศจะไม่รู้ว่าใครเป็นคนรายงาน</p>
      <div className="report-reasons">
        {Object.entries(REPORT_REASONS).map(([k, n]) => (
          <label key={k} className="chk"><input type="radio" name="rr" checked={reason === k} onChange={() => setReason(k as ReportReason)} /> {n}</label>
        ))}
      </div>
      <label htmlFor="rdetail" style={{ marginTop: 8 }}>รายละเอียด{reason === 'other' ? ' (ต้องกรอก)' : ' (ถ้ามี)'}</label>
      <textarea id="rdetail" rows={3} maxLength={1000} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="เช่น โทรไปแล้วหอบอกไม่มีห้องนี้" />
      {err && <div className="err">{err}</div>}
      <div className="adm-act" style={{ marginTop: 8 }}>
        <button type="button" className="btn" disabled={busy} onClick={send}>{busy ? 'กำลังส่ง...' : 'ส่งรายงาน'}</button>
        <button type="button" className="btn sec" onClick={() => setOpen(false)}>ยกเลิก</button>
      </div>
    </div>
  );
}
