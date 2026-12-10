'use client';

import { createContext, useContext } from 'react';
import { tr, type Lang } from '@/lib/i18n';

const Ctx = createContext<Lang>('th');

/** ส่งภาษาที่เลือกให้ client component ทั้งเว็บ (ตั้งใน layout) */
export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
/** ภาษา + ตัวแปลข้อความ สำหรับ client component */
export const useT = () => {
  const lang = useContext(Ctx);
  return { lang, t: tr(lang) };
};
