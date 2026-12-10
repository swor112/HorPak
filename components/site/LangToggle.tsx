'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useLang } from './LangProvider';

/** สลับภาษา ไทย / English · จำไว้ในคุกกี้ 1 ปี แล้วโหลดหน้าเดิมเป็นภาษาที่เลือก */
export default function LangToggle() {
  const lang = useLang();
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (next: 'th' | 'en') => {
    if (next === lang) return;
    document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = next;
    start(() => router.refresh());
  };
  return (
    <div className={`lang-t${pending ? ' busy' : ''}`} role="group" aria-label={lang === 'en' ? 'Language' : 'ภาษา'}>
      <button type="button" aria-pressed={lang === 'th'} onClick={() => set('th')} title="ภาษาไทย">TH</button>
      <button type="button" aria-pressed={lang === 'en'} onClick={() => set('en')} title="English">EN</button>
    </div>
  );
}
