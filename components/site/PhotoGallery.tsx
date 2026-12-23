'use client';

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useT } from './LangProvider';

/** ดูรูปเต็มจอ: ‹ › ปัดซ้ายขวา ปุ่มลูกศร Esc ปิด · at = null คือปิดอยู่ */
export function Lightbox({ urls, at, setAt, alt, label }: { urls: string[]; at: number | null; setAt: Dispatch<SetStateAction<number | null>>; alt: (i: number) => string; label: string }) {
  const { t } = useT();
  const n = urls.length;
  const go = useCallback((d: number) => setAt((i) => (i === null ? i : (i + d + n) % n)), [n, setAt]);
  const touch = useRef<number | null>(null);
  const thumbs = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (at === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAt(null);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; // ไม่ให้หน้าด้านหลังเลื่อนตามตอนดูรูป
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [at, go, setAt]);

  // เลื่อนแถบรูปย่อให้เห็นรูปที่กำลังดู
  useEffect(() => {
    if (at !== null) thumbs.current?.children[at]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [at]);

  if (at === null) return null;
  return (
      <div className="lb" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => { if (e.target === e.currentTarget) setAt(null); }}>
        <div className="lb-top">
          <span className="lb-cnt">{at + 1} / {n}</span>
          <button type="button" className="lb-x" onClick={() => setAt(null)} aria-label={t('ปิด', 'Close')}>✕</button>
        </div>
        <div className="lb-stage"
          onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touch.current === null) return;
            const dx = e.changedTouches[0].clientX - touch.current; touch.current = null;
            if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
          }}>
          <img src={urls[at]} alt={alt(at)} />
          {n > 1 && <>
            <button type="button" className="lb-nav prev" onClick={() => go(-1)} aria-label={t('รูปก่อนหน้า', 'Previous photo')}>‹</button>
            <button type="button" className="lb-nav next" onClick={() => go(1)} aria-label={t('รูปถัดไป', 'Next photo')}>›</button>
          </>}
        </div>
        {n > 1 && (
          <div className="lb-thumbs" ref={thumbs}>
            {urls.map((u, i) => (
              <button type="button" key={u} className={i === at ? 'on' : undefined} onClick={() => setAt(i)} aria-label={alt(i)} aria-current={i === at}>
                <img src={u} alt="" />
              </button>
            ))}
          </div>
        )}
      </div>
  );
}

/**
 * รูปห้องในหน้าประกาศ: แสดง 3 รูปแรก (จอเล็ก 1 รูป) + ปุ่ม "ดูรูปทั้งหมด"
 * กดรูปใดก็ได้ → เปิดดูเต็มจอ เลื่อนด้วยปุ่ม ‹ › ปัดซ้ายขวา หรือปุ่มลูกศรบนคีย์บอร์ด · Esc ปิด
 */
export default function PhotoGallery({ urls }: { urls: string[] }) {
  const { t } = useT();
  const [at, setAt] = useState<number | null>(null);
  const n = urls.length;
  if (!n) return null;
  const alt = (i: number) => t(`รูปห้อง ${i + 1} จาก ${n}`, `Room photo ${i + 1} of ${n}`);
  return (
    <>
      <div className="gal">
        {urls.slice(0, 3).map((u, i) => (
          <button type="button" className="photo" key={u} onClick={() => setAt(i)} aria-label={t(`ดูรูปที่ ${i + 1}`, `View photo ${i + 1}`)}>
            <img src={u} alt={alt(i)} />
          </button>
        ))}
        {n > 1 && (
          <button type="button" className="gal-all" onClick={() => setAt(0)}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z" /></svg>
            {t(`ดูรูปทั้งหมด (${n})`, `All photos (${n})`)}
          </button>
        )}
      </div>

      <Lightbox urls={urls} at={at} setAt={setAt} alt={alt} label={t('รูปห้อง', 'Room photos')} />
    </>
  );
}
