'use client';

import { useEffect, useState } from 'react';

/** มือถือ/จอสัมผัส: Enter = ขึ้นบรรทัดใหม่ ส่งด้วยปุ่มเท่านั้น (อ่านฝั่ง client หลัง mount กัน hydration mismatch) */
export function useCoarsePointer() {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const on = () => setCoarse(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return coarse;
}

/** Enter แบบนี้ = ส่งข้อความ · จอสัมผัส/Shift+Enter ขึ้นบรรทัดใหม่ · กำลังพิมพ์ผ่าน IME (เช่นแป้นไทยบางแบบ) ยังไม่ส่ง */
export function isSendEnter(e: React.KeyboardEvent<HTMLTextAreaElement>, coarse: boolean) {
  return !coarse && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229;
}
