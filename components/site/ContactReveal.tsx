'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { useT } from '@/components/site/LangProvider';

/** เจ้าของประกาศดูเบอร์/LINE ของผู้จอง (ฐานข้อมูลอนุญาตเฉพาะการจองที่ชำระค่าจองแล้ว) */
export default function ContactReveal({ requestId }: { requestId: number }) {
  const { lang, t } = useT();
  const [c, setC] = useState<{ name: string; phone: string; line_id: string } | null>(null);
  const [err, setErr] = useState('');
  if (c) return <div className="lock open"><div className="row"><span>{t('ชื่อ', 'Name')}</span><span>{c.name}</span></div><div className="row"><span>{t('โทร', 'Phone')}</span><span>{c.phone}</span></div><div className="row"><span>LINE</span><span>{c.line_id}</span></div></div>;
  return (
    <span>
      <button className="btn sec" onClick={async () => {
        const { data, error } = await createClient().rpc('get_request_contact', { p_id: requestId });
        if (error) setErr(errText(error, lang)); else setC((data as typeof c[])[0]);
      }}>{t('ดูเบอร์และ LINE ผู้จอง', 'Show booker phone & LINE')}</button>
      {err && <span className="err">{err}</span>}
    </span>
  );
}
