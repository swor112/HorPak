'use client';

import { useEffect, useState } from 'react';
import Icon from './Icon';
import { useT } from '@/components/site/LangProvider';

type Mode = 'light' | 'dark';

/** สลับธีม ขาว (สว่าง) / ดำ (มืด) · จำไว้ในคุกกี้ 1 ปี ทุกหน้าโหลดมาเป็นธีมที่เลือกทันที */
export default function ThemeToggle() {
  const { t } = useT();
  const [mode, setMode] = useState<Mode | null>(null);

  useEffect(() => {
    const set = document.documentElement.dataset.theme;
    setMode(set === 'light' || set === 'dark' ? set : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }, []);

  const flip = () => {
    const next: Mode = mode === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
    setMode(next);
  };

  const dark = mode === 'dark';
  return (
    <button type="button" className="theme-t" onClick={flip} disabled={!mode}
      aria-label={dark ? t('เปลี่ยนเป็นธีมสว่าง (ขาว)', 'Switch to light theme') : t('เปลี่ยนเป็นธีมมืด (ดำ)', 'Switch to dark theme')} title={dark ? t('ธีมสว่าง (ขาว)', 'Light theme') : t('ธีมมืด (ดำ)', 'Dark theme')}>
      <span className={`tt-track${dark ? ' on' : ''}`}><span className="tt-knob"><Icon name={dark ? 'moon' : 'sun'} size={14} /></span></span>
    </button>
  );
}
