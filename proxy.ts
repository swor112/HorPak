import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from './lib/csp';
import { timeoutFetch } from './lib/supabase/timeout-fetch';

/** ใส่ CSP ที่มี nonce ใหม่ทุก request แล้วต่ออายุ session ของ Supabase */
export async function proxy(request: NextRequest) {
  const csp = buildCsp(btoa(crypto.randomUUID()));
  // Next อ่าน nonce จาก header นี้ของ request แล้วใส่ในแท็ก script ให้เอง (ทับค่าที่ผู้ใช้ส่งมา)
  request.headers.set('Content-Security-Policy', csp);
  const next = () => {
    const r = NextResponse.next({ request });
    r.headers.set('Content-Security-Policy', csp);
    return r;
  };
  let response = next();
  if (/^\/demo(\/|$)/.test(request.nextUrl.pathname)) return response; // ต้นแบบไม่ใช้ฐานข้อมูล

  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    // sameSite/secure ของคุกกี้ session ดูเหตุผลที่ lib/supabase/server.ts (ต้องตรงกัน)
    cookieOptions: { sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' },
    // ต่ออายุ session ช้าสุด 5 วินาที: ถ้า Supabase ค้าง ยังเปิดหน้าได้ (แค่ไม่ต่ออายุรอบนี้)
    global: { fetch: timeoutFetch(5_000) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = next();
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        // ห้าม CDN แคชคำตอบที่มีคุกกี้ session ใหม่ (คนอื่นจะได้ session นี้ไป)
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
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
  // path ที่ยกเว้นต้องตรงกับ CSP ใน next.config.ts
  matcher: ['/((?!_next/static|_next/image|rooms/|favicon\\.ico$|hero\\.jpg$|robots\\.txt$|sitemap\\.xml$).*)'],
};
