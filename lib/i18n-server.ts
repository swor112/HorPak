import { cache } from 'react';
import { cookies } from 'next/headers';
import { isLang, tr, type Lang } from './i18n';

/** ภาษาที่ผู้ใช้เลือก (คุกกี้ lang) · ไม่ได้เลือก = ไทย */
export const getLang = cache(async (): Promise<Lang> => {
  const v = (await cookies()).get('lang')?.value;
  return isLang(v) ? v : 'th';
});

/** ภาษา + ตัวแปลข้อความ สำหรับ server component */
export const getT = async () => {
  const lang = await getLang();
  return { lang, t: tr(lang) };
};
