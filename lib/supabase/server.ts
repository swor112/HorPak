import { createServerClient } from '@supabase/ssr';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { timeoutFetch } from './timeout-fetch';

/**
 * คุกกี้ session: sameSite=lax กันส่งข้ามเว็บ · secure บน production (Vercel เป็น https เสมอ
 * ส่วน http://localhost เบราว์เซอร์ยอมรับคุกกี้ secure อยู่แล้ว) · httpOnly ปิดตามค่าเดิมของ @supabase/ssr
 * เพราะ client component เรียก Supabase จากเบราว์เซอร์และต้องอ่าน session จากคุกกี้นี้
 * ต้องตรงกับ proxy.ts และ lib/supabase/client.ts
 */
export const SESSION_COOKIE = { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' } as const;

/** ใช้ใน server component / route handler · สิทธิ์ตามผู้ใช้ที่ล็อกอิน (RLS) */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: SESSION_COOKIE,
    global: { fetch: timeoutFetch() },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          /* เรียกจาก server component: proxy.ts เป็นคนต่ออายุ session ให้แล้ว */
        }
      },
    },
  });
}

/**
 * ผู้ใช้ปัจจุบัน + profile (null ถ้ายังไม่ล็อกอิน) · cache: Header กับหน้าเว็บใช้คำตอบเดียวกันต่อ 1 การเปิดหน้า
 * down = ระบบบัญชีไม่ตอบ (ไม่รู้ว่าล็อกอินอยู่ไหม) หน้าสาธารณะแสดงแบบยังไม่ล็อกอินไปก่อน
 */
export const getMe = cache(async () => {
  const sb = await createClient();
  const { data: { user }, error } = await sb.auth.getUser();
  if (!user) return { sb, user: null, profile: null, aal: null, down: isAuthRetryableFetchError(error) };
  const [{ data: profile }, { data: aal }] = await Promise.all([
    sb.from('profiles').select('*').eq('id', user.id).single(),
    sb.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  return { sb, user, profile, aal: aal?.currentLevel ?? 'aal1', down: false };
});

/** หน้าที่ต้องล็อกอิน: ยังไม่ล็อกอิน → หน้าเข้าสู่ระบบแล้วกลับมาที่ next · ระบบไม่ตอบ → หน้า "โหลดไม่สำเร็จ ลองใหม่" */
export async function requireMe(next: string) {
  const { sb, user, profile, aal, down } = await getMe();
  if (down) throw new Error('auth service unavailable');
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!profile) throw new Error('profile unavailable');
  return { sb, user, profile, aal };
}
