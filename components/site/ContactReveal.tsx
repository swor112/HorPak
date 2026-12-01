'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';

/** เจ้าของประกาศดูเบอร์/LINE ของผู้จอง (ฐานข้อมูลอนุญาตเฉพาะการจองที่ชำระค่าจองแล้ว) */
export default function ContactReveal({ requestId }: { requestId: number }) {
  const [c, setC] = useState<{ name: string; phone: string; line_id: string } | null>(null);
  const [err, setErr] = useState('');
  if (c) return <div className="lock open"><div className="row"><span>ชื่อ</span><span>{c.name}</span></div><div className="row"><span>โทร</span><span>{c.phone}</span></div><div className="row"><span>LINE</span><span>{c.line_id}</span></div></div>;
  return (
    <span>
      <button className="btn sec" onClick={async () => {
        const { data, error } = await createClient().rpc('get_request_contact', { p_id: requestId });
        if (error) setErr(errText(error)); else setC((data as typeof c[])[0]);
      }}>ดูเบอร์และ LINE ผู้จอง</button>
      {err && <span className="err">{err}</span>}
    </span>
  );
}
