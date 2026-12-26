'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useT } from './LangProvider';

export const ONLINE_MS = 60_000;
/** โชว์ป้ายเมื่อมีคนออนไลน์ตั้งแต่เท่านี้ขึ้นไป */
export const SHOW_FROM = 100;
const KEY = 'horsure-online';
const DAY = 86_400_000;
const FAILS_TO_HIDE = 3;
let memo = '';

/** รหัสสุ่มของเบราว์เซอร์ (หลายแท็บนับเป็น 1 คน) เปลี่ยนใหม่ทุกวัน ไม่ผูกกับบัญชี */
export function visitorId(now = Date.now()) {
  try {
    const [id, at] = (localStorage.getItem(KEY) ?? '').split('|');
    const age = now - Number(at);
    if (/^[0-9a-f-]{36}$/.test(id) && age >= 0 && age < DAY) return id;
    const fresh = crypto.randomUUID();
    localStorage.setItem(KEY, `${fresh}|${now}`);
    return fresh;
  } catch {
    return (memo ||= crypto.randomUUID()); // เบราว์เซอร์ปิดที่เก็บข้อมูล
  }
}

export const shortCount = (n: number) => (n < 1000 ? String(n) : `${Math.floor(n / 100) / 10}k`);

/** จำนวนคนที่กำลังเปิดเว็บ · ส่งสัญญาณเฉพาะตอนแท็บมองเห็น · ระบบมีปัญหาแค่ซ่อนตัวเลข ไม่กระทบหน้าเว็บ */
export default function OnlineNow() {
  const { t } = useT();
  const sb = useMemo(() => createClient(), []);
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let gone = false, busy = false, fails = 0, last = -Infinity;
    const ping = async (gap: number) => {
      if (busy || document.visibilityState !== 'visible' || Date.now() - last < gap) return;
      busy = true;
      last = Date.now();
      let got: unknown = null;
      try {
        const { data, error } = await sb.rpc('online_ping', { p_id: visitorId() }).abortSignal(AbortSignal.timeout(10_000));
        if (!error) got = data;
      } catch { /* เน็ตหลุด: ลองใหม่รอบหน้า */ }
      busy = false;
      if (gone) return;
      if (typeof got === 'number') { fails = 0; setN(got); }
      else if (++fails >= FAILS_TO_HIDE) setN(null);
    };
    ping(0);
    const tick = setInterval(() => ping(0), ONLINE_MS);
    const seen = () => ping(15_000); // สลับแท็บไปมาไม่ยิงถี่
    document.addEventListener('visibilitychange', seen);
    return () => { gone = true; clearInterval(tick); document.removeEventListener('visibilitychange', seen); };
  }, [sb]);
  if (n === null || n < SHOW_FROM) return null;
  return (
    <div className="wrap onl">
      <span className="onl-p" title={t('จำนวนคนที่กำลังเปิดเว็บนี้โดยประมาณ', 'Approximate number of people on this site right now')}><i aria-hidden="true" />{t(`ออนไลน์ ${shortCount(n)} คน`, `${shortCount(n)} online`)}</span>
    </div>
  );
}
