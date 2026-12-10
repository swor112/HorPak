'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { promptPayPayload } from '@/lib/promptpay';
import { useT } from '@/components/site/LangProvider';

const PROMPTPAY = process.env.NEXT_PUBLIC_PROMPTPAY_ID;

/** วาด QR พร้อมเพย์ของยอดที่ระบุ สแกนแล้วจ่ายได้เลย */
export default function PromptPayQR({ amount }: { amount: number }) {
  const { t } = useT();
  const [svg, setSvg] = useState('');
  useEffect(() => {
    if (!PROMPTPAY) return;
    let cancelled = false;
    QRCode.toString(promptPayPayload(PROMPTPAY, amount), { type: 'svg', margin: 1, width: 220 })
      .then((s) => { if (!cancelled) setSvg(s); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [amount]);

  if (!PROMPTPAY) return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'center', margin: '8px 0' }}>
      {svg ? <div style={{ width: 220, height: 220 }} dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="note">{t('กำลังสร้าง QR...', 'Generating QR...')}</div>}
    </div>
  );
}
