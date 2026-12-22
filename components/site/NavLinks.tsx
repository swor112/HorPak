'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon, { type IconName } from './Icon';
import { useT } from './LangProvider';

/**
 * เมนูหลักกลางหัวเว็บ (จอกว้าง) · เลือกประเภทประกาศ (หอ/บ้านเช่า/ขายต่อ) ใช้แท็บในกล่องค้นหาหน้าแรก ไม่ใส่ซ้ำที่นี่
 */
export default function NavLinks() {
  const path = usePathname();
  const { t } = useT();
  const links: [string, IconName, string][] = [
    ['/', 'home', t('หน้าแรก', 'Home')],
    ['/services', 'truck', t('บริการเสริม', 'Services')],
    ['/services/join', 'store', t('สมัครพาร์ทเนอร์', 'Become a partner')],
    ['/support', 'chat', t('ช่วยเหลือ', 'Help')],
  ];
  return (
    <nav className="nav-main" aria-label={t('เมนูหลัก', 'Main menu')}>
      {links.map(([href, icon, label]) => (
        <Link key={href} href={href} className={path === href ? 'on' : undefined} aria-current={path === href ? 'page' : undefined}><Icon name={icon} />{label}</Link>
      ))}
    </nav>
  );
}
