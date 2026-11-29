import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

/** ใช้ใน server component / route handler · สิทธิ์ตามผู้ใช้ที่ล็อกอิน (RLS) */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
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

/** ผู้ใช้ปัจจุบัน + profile (null ถ้ายังไม่ล็อกอิน) */
export async function getMe() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { sb, user: null, profile: null, aal: null };
  const [{ data: profile }, { data: aal }] = await Promise.all([
    sb.from('profiles').select('*').eq('id', user.id).single(),
    sb.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  return { sb, user, profile, aal: aal?.currentLevel ?? 'aal1' };
}
