import { createBrowserClient } from '@supabase/ssr';

/** ใช้ในหน้าเว็บฝั่งเบราว์เซอร์ (component ที่มี 'use client') */
export function createClient() {
  // sameSite/secure ของคุกกี้ session ดูเหตุผลที่ lib/supabase/server.ts (ต้องตรงกัน)
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' },
  });
}
