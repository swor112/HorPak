'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import Icon from './Icon';
import { useT } from './LangProvider';
import { DEFAULT_CATEGORIES, catIcon, catName, type ServiceCategory } from '@/lib/services';

/** ปุ่มบริการเสริมบนแถบหัวเว็บ: กดแล้วมีเมนูหมวดบริการ (แอดมินตั้งเอง) · ปิดเองเมื่อกดข้างนอก กด Esc หรือเปลี่ยนหน้า */
export default function ServicesMenu({ cats = DEFAULT_CATEGORIES }: { cats?: ServiceCategory[] }) {
  const { lang, t } = useT();
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => { ref.current?.removeAttribute('open'); }, [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) ref.current.removeAttribute('open'); };
    // กด Esc ปิดเมนูแล้วคืนโฟกัสให้ปุ่ม ผู้ใช้คีย์บอร์ดไม่หลงตำแหน่ง
    const esc = (e: KeyboardEvent) => {
      const d = ref.current;
      if (e.key !== 'Escape' || !d?.open) return;
      d.removeAttribute('open');
      d.querySelector('summary')?.focus();
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, []);
  return (
    <details className="svc-menu" ref={ref}>
      <summary className={`svc-btn${path === '/services' ? ' on' : ''}`} title={t('บริการเสริม', 'Extra services')} aria-label={t('บริการเสริม', 'Extra services')}>
        <Icon name="truck" /><span>{t('บริการเสริม', 'Services')}</span>
      </summary>
      <div className="acct-menu svc-dd">
        {cats.map((c) => (
          <Link key={c.key} href={`/services?type=${encodeURIComponent(c.key)}`} className="am-i" onClick={() => ref.current?.removeAttribute('open')}>
            <Icon name={catIcon(c)} /><span>{catName(c, lang)}</span>
          </Link>
        ))}
        <Link href="/services" className="am-i svc-all" onClick={() => ref.current?.removeAttribute('open')}><Icon name="right" /><span>{t('ดูบริการทั้งหมด', 'All services')}</span></Link>
        <Link href="/services/join" className="am-i svc-join" onClick={() => ref.current?.removeAttribute('open')}><Icon name="store" /><span>{t('สมัครพาร์ทเนอร์', 'Become a partner')}</span></Link>
      </div>
    </details>
  );
}
