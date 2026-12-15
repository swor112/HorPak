import { cache } from 'react';
import { getThemeCached } from '@/lib/public-data';
import type { SiteTheme } from './theme';

/** อ่านหน้าตาเว็บ (แคชฝั่งเซิร์ฟเวอร์ 60 วินาที ทุกคนเห็นเหมือนกัน) · ถ้าอ่านไม่ได้ใช้ค่าเริ่มต้น เว็บไม่พัง */
export const getTheme = cache(async (): Promise<SiteTheme | null> => {
  try {
    return await getThemeCached();
  } catch {
    return null;
  }
});
