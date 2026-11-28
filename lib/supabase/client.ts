import { createBrowserClient } from '@supabase/ssr';

/** ใช้ในหน้าเว็บฝั่งเบราว์เซอร์ (component ที่มี 'use client') */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
}
