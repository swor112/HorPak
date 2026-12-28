'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '@/components/site/Icon';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@/components/site/LangProvider';
import { CHAT_BUCKET, isPdfPath } from '@/lib/support';

/** ปุ่มแนบรูปหรือ PDF · ใส่ label = ปุ่มมีข้อความ (ไม่ใส่ = ปุ่มไอคอนในแชท) */
export function FilePicker({ file, onChange, disabled, label }: { file: File | null; onChange: (f: File) => void; disabled?: boolean; label?: string }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const hint = label ?? (file ? t('เปลี่ยนไฟล์แนบ', 'Change attachment') : t('แนบรูปหรือไฟล์ PDF', 'Attach a photo or PDF'));
  return <>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden
      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onChange(f); }} />
    <button type="button" className={`btn sec ${label ? '' : 'chat-pick'}`} disabled={disabled} onClick={() => input.current?.click()} aria-label={hint} title={hint}>
      {label ?? <Icon name="clip" size={22} />}
    </button>
  </>;
}

/** ไฟล์ที่เลือกไว้ก่อนส่ง (เอาออกได้) */
export function FilePreview({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled?: boolean }) {
  const { t } = useT();
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file.type.startsWith('image/')) { setUrl(''); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <div className="chat-prev">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt={t('รูปที่จะส่ง', 'Photo to send')} />}
      <span>{file.name}</span>
      <button type="button" className="btn sec" disabled={disabled} onClick={onRemove}>{t('เอาออก', 'Remove')}</button>
    </div>
  );
}

const LINK_S = 3600;
/** ไฟล์แนบในแชท: อยู่ในที่เก็บส่วนตัว จึงขอลิงก์ชั่วคราว 1 ชม. และต่ออายุเองขณะเปิดหน้าค้างไว้ */
export default function ChatFile({ path }: { path: string }) {
  const { t } = useT();
  const sb = useMemo(() => createClient(), []);
  const [url, setUrl] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    setBad(false);
    sb.storage.from(CHAT_BUCKET).createSignedUrl(path, LINK_S).then(({ data }) => {
      if (!alive) return;
      if (data?.signedUrl) setUrl(data.signedUrl); else setBad(true);
    }, () => { if (alive) setBad(true); });
    const again = setTimeout(() => setRound((n) => n + 1), (LINK_S - 300) * 1000);
    return () => { alive = false; clearTimeout(again); };
  }, [sb, path, round]);
  if (bad) return <button type="button" className="btn sec" onClick={() => setRound((n) => n + 1)}>{t('เปิดไฟล์ไม่ได้ แตะเพื่อลองใหม่', 'File failed to load. Tap to retry.')}</button>;
  if (!url) return <div className="chat-img"><span>{t('กำลังโหลดไฟล์...', 'Loading file...')}</span></div>;
  if (isPdfPath(path)) return <a className="chat-pdf" href={url} target="_blank" rel="noopener noreferrer"><Icon name="clip" size={18} /> {t('เปิดไฟล์ PDF', 'Open PDF')}</a>;
  return (
    <a className="chat-img" href={url} target="_blank" rel="noopener noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={t('รูปที่แนบ', 'Attached photo')} onError={() => setBad(true)} />
    </a>
  );
}
