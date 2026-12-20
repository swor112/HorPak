'use client';

import { useEffect } from 'react';

/** เริ่มสคริปต์ของต้นแบบ (legacy/main.js) หลังหน้าเว็บแสดงผลแล้ว */
export default function LegacyMount() {
  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    import('@/legacy/main.js').then((m) => {
      if (!cancelled) stop = m.init();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  return null;
}
