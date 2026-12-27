'use client';

/* eslint-disable @next/next/no-img-element */
import { useState } from 'react';
import { photoUrl } from '@/lib/db';
import { Lightbox } from './PhotoGallery';
import { useT } from './LangProvider';

/** รูปพาร์ทเนอร์: หน้าร้านรูปใหญ่ + ผลงานไม่เกิน 4 รูป กดดูเต็มจอ · onRemove = ปุ่มเอารูปออก (แอดมินและเจ้าของร้าน) */
export default function PartnerPhotos({ name, shop, work, onRemove, busy }: { name: string; shop: string | null; work: string[] | null; onRemove?: (path: string) => void; busy?: boolean }) {
  const { t } = useT();
  const [at, setAt] = useState<number | null>(null);
  const works = work ?? [];
  const paths = shop ? [shop, ...works] : works;
  if (!paths.length) return null;
  const alt = (i: number) => (shop && i === 0 ? t(`หน้าร้าน ${name}`, `${name} storefront`) : t(`ผลงาน ${name} รูปที่ ${shop ? i : i + 1}`, `${name} work photo ${shop ? i : i + 1}`));
  const pic = (p: string, cls: string) => {
    const i = paths.indexOf(p);
    return (
      <div key={p} className={cls}>
        <button type="button" className="pp-img" onClick={() => setAt(i)} aria-label={t(`ดูรูป: ${alt(i)}`, `View: ${alt(i)}`)}><img src={photoUrl(p)} alt={alt(i)} loading="lazy" /></button>
        {onRemove && <button type="button" className="linkbtn" disabled={busy} onClick={() => onRemove(p)}>{t('เอารูปออก', 'Remove')}</button>}
      </div>
    );
  };
  return (
    <div className="pp">
      {shop && pic(shop, 'pp-shop')}
      {works.length > 0 && <><div className="note pp-lb">{t('ผลงาน', 'Past work')}</div><div className="pp-work">{works.map((p) => pic(p, 'pp-w'))}</div></>}
      <Lightbox urls={paths.map(photoUrl)} at={at} setAt={setAt} alt={alt} label={t(`รูปของ ${name}`, `Photos of ${name}`)} />
    </div>
  );
}
