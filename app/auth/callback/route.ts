import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { safeNext } from '@/lib/safe-next';

/** กลับจาก Google: แลกโค้ดเป็น session แล้วพาไปหน้าถัดไป (รับเฉพาะ path ภายในเว็บ) */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'), '/welcome');
  if (code) {
    const sb = await createClient();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    // คำตอบนี้มีคุกกี้ session: ห้ามแคช
    if (!error) return NextResponse.redirect(new URL(next, url.origin), { headers: { 'Cache-Control': 'private, no-cache, no-store, max-age=0' } });
  }
  return NextResponse.redirect(new URL('/login?error=google', url.origin));
}
