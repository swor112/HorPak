import { createClient } from '@supabase/supabase-js';
import { timeoutFetch } from '@/lib/supabase/timeout-fetch';

/** ให้ระบบเฝ้าเว็บ (.github/workflows/monitor.yml) เช็ก: เว็บตอบ และอ่านฐานข้อมูลได้จริง (ไม่ผ่านแคช) · ไม่บอกรายละเอียด error */
export const dynamic = 'force-dynamic';

export async function GET() {
  let ok = false;
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: timeoutFetch(5_000) },
    });
    const { error } = await sb.from('posts').select('id').limit(1);
    if (error) console.error('health: database', error.code);
    ok = !error;
  } catch (e) {
    console.error('health: unhandled', e instanceof Error ? e.name : typeof e);
  }
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
