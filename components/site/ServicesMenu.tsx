'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import Icon from './Icon';
import { useT } from './LangProvider';
import { SERVICES, SERVICE_KEYS } from '@/lib/services';

/** ปุ่มบริการเสริมบนแถบหัวเว็บ: กดแล้วมีเมนู ย้ายของ / ทำความสะอาด / ซักผ้า · ปิดเองเมื่อกดข้างนอกหรือเปลี่ยนหน้า */
export default function ServicesMenu() {
  const { lang, t } = useT();
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => { ref.current?.removeAttribute('open'); }, [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) ref.current.removeAttribute('open'); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  return (
    <details className="svc-menu" ref={ref}>
      <summary className={`svc-btn${path === '/services' ? ' on' : ''}`} title={t('บริการเสริม', 'Extra services')} aria-label={t('บริการเสริม', 'Extra services')}>
        <Icon name="truck" /><span>{t('บริการเสริม', 'Services')}</span>
      </summary>
      <div className="acct-menu svc-dd">
        {SERVICE_KEYS.map((k) => (
          <Link key={k} href={`/services?type=${k}`} className="am-i" onClick={() => ref.current?.removeAttribute('open')}>
            <Icon name={SERVICES[k].icon} /><span>{lang === 'en' ? SERVICES[k].en : SERVICES[k].th}</span>
          </Link>
        ))}
        <Link href="/services" className="am-i svc-all" onClick={() => ref.current?.removeAttribute('open')}><Icon name="right" /><span>{t('ดูบริการทั้งหมด', 'All services')}</span></Link>
      </div>
    </details>
  );
}
