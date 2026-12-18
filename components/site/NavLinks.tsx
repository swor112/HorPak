'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import Icon from './Icon';
import { useT } from './LangProvider';

/** เมนูหลักกลางหัวเว็บ: หน้าแรก / หอให้เช่า / บ้านเช่า / ขายต่อสัญญา (ไฮไลต์อันที่เปิดอยู่) */
export default function NavLinks() {
  const path = usePathname();
  const kind = useSearchParams().get('kind');
  const { t } = useT();
  const on = (k: string) => path === '/' && (k === 'all' ? !kind || kind === 'all' : kind === k);
  return (
    <nav className="nav-main" aria-label={t('เมนูหลัก', 'Main menu')}>
      <Link href="/" className={on('all') ? 'on' : undefined} aria-current={on('all') ? 'page' : undefined}><Icon name="home" />{t('หน้าแรก', 'Home')}</Link>
      <Link href="/?kind=rent" className={on('rent') ? 'on' : undefined} aria-current={on('rent') ? 'page' : undefined}><Icon name="building" />{t('หอให้เช่า', 'Dorms for rent')}</Link>
      <Link href="/?kind=house" className={on('house') ? 'on' : undefined} aria-current={on('house') ? 'page' : undefined}><Icon name="house" />{t('บ้านเช่า', 'Houses for rent')}</Link>
      <Link href="/?kind=resale" className={on('resale') ? 'on' : undefined} aria-current={on('resale') ? 'page' : undefined}><Icon name="tag" />{t('ขายต่อสัญญา', 'Lease resale')}</Link>
    </nav>
  );
}

/** แสดงระหว่างรอ (หน้าที่สร้างไว้ล่วงหน้า) · หน้าตาเหมือนกันแต่ยังไม่ไฮไลต์ */
export function NavFallback() {
  const { t } = useT();
  return (
    <nav className="nav-main" aria-label={t('เมนูหลัก', 'Main menu')}>
      <Link href="/"><Icon name="home" />{t('หน้าแรก', 'Home')}</Link>
      <Link href="/?kind=rent"><Icon name="building" />{t('หอให้เช่า', 'Dorms for rent')}</Link>
      <Link href="/?kind=house"><Icon name="house" />{t('บ้านเช่า', 'Houses for rent')}</Link>
      <Link href="/?kind=resale"><Icon name="tag" />{t('ขายต่อสัญญา', 'Lease resale')}</Link>
    </nav>
  );
}
