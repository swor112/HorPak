'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshListings } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import { useT } from '@/components/site/LangProvider';

/** ปุ่มเรียกฟังก์ชันในฐานข้อมูล (สิทธิ์ตรวจที่ฐานข้อมูล) แล้วรีเฟรชหน้า */
export default function RpcButton({ fn, args, label, confirm, className = 'btn sec' }:
  { fn: string; args: Record<string, unknown>; label: string; confirm?: string; className?: string }) {
  const { lang, t } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <span>
      <button className={className} disabled={busy} onClick={async () => {
        if (confirm && !window.confirm(confirm)) return;
        setBusy(true); setErr('');
        const { error } = await createClient().rpc(fn, args);
        setBusy(false);
        if (error) setErr(errText(error, lang)); else void refreshListings().catch(() => {}).finally(() => router.refresh());
      }}>{busy ? t('กำลังดำเนินการ...', 'Working...') : label}</button>
      {err && <span className="err" style={{ display: 'block' }}>{err}</span>}
    </span>
  );
}
