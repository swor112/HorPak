import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { SiteTheme } from './theme';

/** อ่านหน้าตาเว็บจากฐานข้อมูล (ครั้งเดียวต่อคำขอ) · ถ้าอ่านไม่ได้ใช้ค่าเริ่มต้น เว็บไม่พัง */
export const getTheme = cache(async (): Promise<SiteTheme | null> => {
  try {
    const sb = await createClient();
    const { data } = await sb.from('site_theme').select('primary_color,hero_title,hero_sub,hero_path').maybeSingle();
    return (data as SiteTheme | null) ?? null;
  } catch {
    return null;
  }
});
