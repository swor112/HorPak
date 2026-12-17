'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** ดึงข้อมูลหน้าใหม่จาก server เป็นระยะ เฉพาะตอนแท็บมองเห็น (เช่นรายการห้องแชทแอดมิน ให้ห้องใหม่/ตัวนับขึ้นเอง) */
export default function AutoRefresh({ ms = 15_000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, ms);
    const onVis = () => { if (document.visibilityState === 'visible') router.refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(tick); document.removeEventListener('visibilitychange', onVis); };
  }, [router, ms]);
  return null;
}
