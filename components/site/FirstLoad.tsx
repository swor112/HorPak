'use client';

import { useEffect, useState, type DependencyList } from 'react';
import { errText } from '@/lib/db';
import { useT } from './LangProvider';

/**
 * โหลดข้อมูลตอนเปิดหน้า (หน้าแบบ client) · ไม่สำเร็จ = ขึ้นข้อความกับปุ่มลองใหม่ ไม่ค้างที่ "กำลังโหลด..."
 * ใช้คู่กัน: const first = useFirstLoad(async () => {...}, [ค่าที่ใช้]); if (!data) return <Loading {...first} />;
 */
export function useFirstLoad(load: () => Promise<unknown>, deps: DependencyList) {
  const { lang } = useT();
  const [err, setErr] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let on = true;
    load().catch((e) => { if (on) setErr(errText(e, lang)); });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { err, retry: () => { setErr(''); setN((x) => x + 1); } };
}

export function Loading({ err, retry }: { err: string; retry: () => void }) {
  const { t } = useT();
  return (
    <div className="wrap form">
      {err
        ? <div className="alert red" role="alert">{err} <button type="button" className="linkbtn" onClick={retry}>{t('ลองใหม่', 'Try again')}</button></div>
        : <p className="note">{t('กำลังโหลด...', 'Loading...')}</p>}
    </div>
  );
}
