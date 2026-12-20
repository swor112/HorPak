'use client';

import { useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';

/** ส่งสัญญาณว่ากำลังใช้งาน (เฉพาะบัญชีที่เข้าสู่ระบบ) ทุก 2 นาทีตอนแท็บมองเห็น ให้แอดมินนับบัญชีที่ใช้งานอยู่ */
export const PING_MS = 120_000;

export default function ActivityPing() {
  const sb = useMemo(() => createClient(), []);
  useEffect(() => {
    let signedIn = false;
    const ping = () => { if (signedIn && document.visibilityState === 'visible') sb.rpc('touch_activity').then(() => {}, () => {}); };
    sb.auth.getSession().then(({ data: { session } }) => { signedIn = !!session; ping(); });
    const { data: { subscription } } = sb.auth.onAuthStateChange((e, session) => {
      const was = signedIn;
      signedIn = !!session;
      if (!was && signedIn && e === 'SIGNED_IN') ping();
    });
    const tick = setInterval(ping, PING_MS);
    document.addEventListener('visibilitychange', ping);
    return () => { clearInterval(tick); document.removeEventListener('visibilitychange', ping); subscription.unsubscribe(); };
  }, [sb]);
  return null;
}
