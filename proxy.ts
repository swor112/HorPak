import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { timeoutFetch } from './lib/supabase/timeout-fetch';

/** ต่ออายุ session ของ Supabase ทุกครั้งที่เปิดหน้า */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    // sameSite/secure ของคุกกี้ session ดูเหตุผลที่ lib/supabase/server.ts (ต้องตรงกัน)
    cookieOptions: { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' },
    // ต่ออายุ session ช้าสุด 5 วินาที: ถ้า Supabase ค้าง ยังเปิดหน้าได้ (แค่ไม่ต่ออายุรอบนี้)
    global: { fetch: timeoutFetch(5_000) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  try {
    await sb.auth.getUser();
  } catch {
    /* Supabase ไม่ตอบ: ปล่อยหน้าเว็บโหลดต่อ */
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|demo|rooms/|hero\\.jpg|robots\\.txt|sitemap\\.xml).*)'],
};
