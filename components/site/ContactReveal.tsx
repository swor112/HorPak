'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { useT } from '@/components/site/LangProvider';

/**
 * ปุ่มดูเบอร์/LINE ของอีกฝ่ายในการจอง (ฐานข้อมูลอนุญาตเฉพาะการจองที่ชำระค่าจองแล้ว)
 * who: booker = เจ้าของประกาศดูของผู้จอง · owner = ผู้จองดูของเจ้าของประกาศ
 */
export default function ContactReveal({ requestId, who = 'booker' }: { requestId: number; who?: 'booker' | 'owner' }) {
  const { lang, t } = useT();
  const [c, setC] = useState<{ name: string; phone: string | null; line_id: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const show = async () => {
    setBusy(true); setErr('');
    const { data, error } = await createClient().rpc('get_request_contact', { p_id: requestId });
    setBusy(false);
    const row = (data as NonNullable<typeof c>[] | null)?.[0];
    if (error || !row) return setErr(errText(error, lang));
    setC(row);
  };

  if (c) return (
    <div className="lock open">
      <div className="row"><span>{t('ชื่อ', 'Name')}</span><span>{c.name}</span></div>
      <div className="row"><span>{t('โทร', 'Phone')}</span><span>{c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : '-'}</span></div>
      <div className="row"><span>LINE</span><span>{c.line_id || '-'}</span></div>
      {who === 'owner' && <div className="alert" style={{ marginTop: 8 }}>{t('ตอนโอนเงินให้เจ้าของ ชื่อบัญชีปลายทางต้องเป็น', 'When you pay the owner, the receiving account name must be')} <b>{c.name}</b> {t('ถ้าไม่ตรงอย่าเพิ่งโอน แล้ว', 'If it differs, do not transfer and')} <Link href="/support">{t('แจ้งทีมงาน', 'tell our team')}</Link></div>}
    </div>
  );
  return (
    <span>
      <button type="button" className={who === 'owner' ? 'btn' : 'btn sec'} disabled={busy} onClick={show}>
        {busy ? t('กำลังโหลด...', 'Loading...') : who === 'owner' ? t('ดูเบอร์และ LINE เจ้าของโพสต์', 'Poster phone & LINE') : t('ดูเบอร์และ LINE ผู้จอง', 'Show booker phone & LINE')}
      </button>
      {err && <span className="err" style={{ display: 'block' }}>{err}</span>}
    </span>
  );
}
