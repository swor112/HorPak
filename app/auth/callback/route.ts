import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** กลับจาก Google: แลกโค้ดเป็น session แล้วพาไปหน้าถัดไป (รับเฉพาะ path ภายในเว็บ) */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const raw = url.searchParams.get('next') || '/welcome';
  const next = /^\/(?![\/\\])/.test(raw) ? raw : '/welcome';
  if (code) {
    const sb = await createClient();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL('/login?error=google', url.origin));
}
