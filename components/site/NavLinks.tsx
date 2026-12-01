'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import Icon from './Icon';

/** เมนูหลักกลางหัวเว็บ: หน้าแรก / หอให้เช่า / ขายต่อสัญญา (ไฮไลต์อันที่เปิดอยู่) */
export default function NavLinks() {
  const path = usePathname();
  const kind = useSearchParams().get('kind');
  const on = (k: string) => path === '/' && (k === 'all' ? !kind || kind === 'all' : kind === k);
  return (
    <nav className="nav-main" aria-label="เมนูหลัก">
      <Link href="/" className={on('all') ? 'on' : undefined} aria-current={on('all') ? 'page' : undefined}><Icon name="home" />หน้าแรก</Link>
      <Link href="/?kind=rent" className={on('rent') ? 'on' : undefined} aria-current={on('rent') ? 'page' : undefined}><Icon name="building" />หอให้เช่า</Link>
      <Link href="/?kind=resale" className={on('resale') ? 'on' : undefined} aria-current={on('resale') ? 'page' : undefined}><Icon name="tag" />ขายต่อสัญญา</Link>
    </nav>
  );
}

/** แสดงระหว่างรอ (หน้าที่สร้างไว้ล่วงหน้า) · หน้าตาเหมือนกันแต่ยังไม่ไฮไลต์ */
export function NavFallback() {
  return (
    <nav className="nav-main" aria-label="เมนูหลัก">
      <Link href="/"><Icon name="home" />หน้าแรก</Link>
      <Link href="/?kind=rent"><Icon name="building" />หอให้เช่า</Link>
      <Link href="/?kind=resale"><Icon name="tag" />ขายต่อสัญญา</Link>
    </nav>
  );
}
