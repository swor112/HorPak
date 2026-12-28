'use client';

import { useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

/**
 * เปิดดูรูปบัตร / เอกสาร / สลิป: บันทึกการเปิดก่อน แล้วจึงสร้างลิงก์อายุ 5 นาที
 * (storage policy ไม่ยอมให้สร้างลิงก์ถ้ายังไม่ได้บันทึก)
 */
export default function SecureFile({ bucket, path, label, purpose }:
  { bucket: 'id-verification' | 'slips' | 'chat-files'; path: string | null; label: string; purpose: string }) {
  const sb = useMemo(() => createClient(), []);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!path) return <span className="note">{label}: ลบแล้วตามกำหนด</span>;
  const isPdf = path.toLowerCase().endsWith('.pdf');

  const open = async () => {
    setBusy(true); setErr('');
    const log = await sb.rpc('admin_open_file', { p_bucket: bucket, p_path: path, p_purpose: purpose });
    if (log.error) { setBusy(false); return setErr(errText(log.error)); }
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 300);
    setBusy(false);
    if (error || !data) return setErr(error ? errText(error) : 'เปิดไฟล์ไม่ได้');
    setUrl(data.signedUrl);
    if (isPdf) window.open(data.signedUrl, '_blank', 'noopener');
  };

  // แท็บเล็ต/มือถือบล็อกหน้าต่างที่เปิดเองได้ จึงมีลิงก์ให้แตะด้วย
  if (url && isPdf) return <a className="btn sec" href={url} target="_blank" rel="noopener noreferrer">เปิด{label}</a>;
  if (url) return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="sfile">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={label} />
    </a>
  );
  return (
    <span className="sfile-btn">
      <button type="button" className="btn sec" disabled={busy} onClick={open}>{busy ? 'กำลังเปิด...' : `ดู${label}`}</button>
      {err && <span className="err">{err}</span>}
    </span>
  );
}
