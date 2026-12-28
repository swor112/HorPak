'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '@/components/site/Icon';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@/components/site/LangProvider';

/** ปุ่มแนบรูปในแชท + ตัวอย่างรูปที่เลือกไว้ (เอาออกได้ก่อนส่ง) */
export function PhotoPicker({ photo, onChange, disabled }: { photo: File | null; onChange: (f: File | null) => void; disabled?: boolean }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  return <>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onChange(f); }} />
    <button type="button" className="btn sec chat-pick" disabled={disabled} onClick={() => input.current?.click()}
      aria-label={photo ? t('เปลี่ยนรูป', 'Change photo') : t('แนบรูป', 'Attach a photo')} title={t('แนบรูป', 'Attach a photo')}>
      <Icon name="photo" size={22} />
    </button>
  </>;
}

export function PhotoPreview({ photo, onRemove, disabled }: { photo: File; onRemove: () => void; disabled?: boolean }) {
  const { t } = useT();
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(photo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  return (
    <div className="chat-prev">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt={t('รูปที่จะส่ง', 'Photo to send')} />}
      <span>{t('รูปที่จะส่ง', 'Photo to send')}</span>
      <button type="button" className="btn sec" disabled={disabled} onClick={onRemove}>{t('เอารูปออก', 'Remove')}</button>
    </div>
  );
}

/** รูปในข้อความของเจ้าของแชทเอง: ไฟล์อยู่ในที่เก็บส่วนตัว จึงขอลิงก์ชั่วคราว 1 ชม. */
export default function ChatPhoto({ path }: { path: string }) {
  const { t } = useT();
  const sb = useMemo(() => createClient(), []);
  const [url, setUrl] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    setBad(false);
    sb.storage.from('slips').createSignedUrl(path, 3600).then(({ data }) => {
      if (!alive) return;
      if (data?.signedUrl) setUrl(data.signedUrl); else setBad(true);
    }, () => { if (alive) setBad(true); });
    return () => { alive = false; };
  }, [sb, path, round]);
  if (bad) return <button type="button" className="btn sec" onClick={() => setRound((n) => n + 1)}>{t('เปิดรูปไม่ได้ แตะเพื่อลองใหม่', 'Photo failed to load. Tap to retry.')}</button>;
  return (
    <a className="chat-img" href={url ?? undefined} target="_blank" rel="noopener noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={t('รูปที่ส่ง', 'Photo you sent')} onError={() => setBad(true)} /> : <span>{t('กำลังโหลดรูป...', 'Loading photo...')}</span>}
    </a>
  );
}
