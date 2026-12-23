'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useT } from './LangProvider';

export type HoldItem = { id: number; href: string; label: string; deadline: string; pending: boolean };

const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * แถบ "กำลังจอง" ใต้หัวเว็บทุกหน้า: เหลือเวลาชำระกี่นาที + ปุ่มกลับไปหน้าชำระเงิน
 * อ่านเวลาหมดจากฐานข้อมูล (หัวเว็บโหลดใหม่ทุกครั้ง) จึงยังเห็นหลังเน็ตหลุด รีเฟรช หรือเปลี่ยนหน้า
 */
export default function BookingBar({ items }: { items: HoldItem[] }) {
  const { t } = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const x = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(x); }, []);
  if (!items.length) return null;
  // ขึ้นรายการที่ใกล้หมดเวลาที่สุด (ที่ยังไม่ได้ส่งสลิป) ก่อน
  const sorted = [...items].sort((a, b) => Number(a.pending) - Number(b.pending) || +new Date(a.deadline) - +new Date(b.deadline));
  const it = sorted[0];
  const left = Math.max(0, +new Date(it.deadline) - now);
  const more = items.length - 1;
  const state = it.pending ? 'wait' : left > 0 ? (left < 5 * 60_000 ? 'hot' : 'run') : 'over';
  return (
    <div className={`hold-bar ${state}`} role="status" aria-live="polite"><div className="wrap hold-in">
      <div className="hold-txt">
        {it.pending ? <>
          <b>{t('ส่งสลิปแล้ว รอทีมงานตรวจ', 'Slip sent, our team is checking it')}</b>
          <span>{it.label} · {t('ห้องยังล็อกไว้ให้คุณ', 'the room stays held for you')}</span>
        </> : left > 0 ? <>
          <b>{t('กำลังจอง', 'Booking in progress')} · {t('เหลือเวลาชำระ', 'time left to pay')} <span className="hold-clock" suppressHydrationWarning>{mmss(left)}</span> {t('นาที', 'min')}</b>
          <span>{it.label}</span>
        </> : <>
          <b>{t('หมดเวลาล็อกห้องแล้ว', 'The room hold has expired')}</b>
          <span>{it.label} · {t('ถ้าโอนไปแล้ว แนบสลิปได้เลย', 'if you already paid, attach your slip')}</span>
        </>}
        {more > 0 && <Link href="/mine" className="hold-more">{t(`+ อีก ${more} รายการ`, `+ ${more} more`)}</Link>}
      </div>
      <Link href={it.href} className="hold-btn">{it.pending ? t('ดูสถานะ', 'View status') : left > 0 ? t('ไปชำระเงิน', 'Go to payment') : t('แนบสลิป', 'Attach slip')}</Link>
    </div></div>
  );
}
