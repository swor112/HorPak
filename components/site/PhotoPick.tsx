'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useState } from 'react';
import { cleanRoomPhotos, fmtSize } from '@/lib/image';
import { errText } from '@/lib/db';
import { useT } from './LangProvider';

/** เลือกรูปได้ไม่เกิน max รูป · ย่ออัตโนมัติไม่เกิน 200 KB ต่อรูปทันทีที่เลือก มีรูปตัวอย่างและปุ่มเอาออก */
export default function PhotoPick({ id, max, files, onFiles, onBusy }: { id: string; max: number; files: File[]; onFiles: (f: File[]) => void; onBusy?: (b: boolean) => void }) {
  const { lang, t } = useT();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const left = max - files.length;

  const pick = async (list: File[]) => {
    if (!list.length) return;
    setErr(''); setBusy(true); onBusy?.(true);
    try {
      onFiles([...files, ...await cleanRoomPhotos(list.slice(0, left), lang)]);
      if (list.length > left) setErr(t(`ใส่ได้ไม่เกิน ${max} รูป ใช้เฉพาะรูปแรกๆ ที่เลือก`, `Up to ${max} photos; only the first ones were added`));
    } catch (e) { setErr(errText(e, lang)); }
    setBusy(false); onBusy?.(false);
  };

  return (
    <div>
      {files.length > 0 && <div className="pk-list">{files.map((f, i) => (
        <div key={urls[i]}><img src={urls[i]} alt="" /><span className="note">{fmtSize(f.size)}</span>
          <button type="button" className="linkbtn" onClick={() => { setErr(''); onFiles(files.filter((_, j) => j !== i)); }}>{t('เอาออก', 'Remove')}</button></div>))}</div>}
      <input id={id} type="file" accept="image/jpeg,image/png,image/webp" multiple={max > 1} hidden={left <= 0} disabled={busy}
        onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; pick(l); }} />
      <p className="note" style={{ margin: '4px 0 0' }}>{busy ? t('กำลังย่อรูป...', 'Shrinking...') : t(`${files.length}/${max} รูป · รูปใหญ่ระบบย่อให้เอง ไม่เกิน 200 KB`, `${files.length}/${max} · large photos are shrunk to 200 KB automatically`)}</p>
      {err && <div className="err">{err}</div>}
    </div>
  );
}
