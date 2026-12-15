// ตรวจ CAPTCHA (Cloudflare Turnstile) ก่อนจองห้อง แล้วออก "ใบผ่าน" อายุ 5 นาที ใช้ได้ครั้งเดียว
//
// หน้าเว็บเรียก: supabase.functions.invoke('captcha', { body: { token } })  (token ได้จากกล่อง Turnstile)
// ผลลัพธ์: { ok: true } ผ่าน → เรียก create_request ต่อได้ · { error } ไม่ผ่าน
// ฐานข้อมูลบังคับเอง (trigger requests_captcha) เมื่อแอดมินเปิด "ยืนยันไม่ใช่บอทก่อนจอง"
// จึงข้ามขั้นนี้ด้วยการยิง API ตรงไม่ได้
//
// ค่าลับตั้งใน Supabase > Edge Functions > Secrets:
//   TURNSTILE_SECRET   Secret key จาก Cloudflare > Turnstile (คู่กับ NEXT_PUBLIC_TURNSTILE_SITE_KEY ของหน้าเว็บ)
//   SITE_URL / ALLOWED_ORIGINS  ใช้ทั้ง CORS และตรวจว่า token ออกให้โดเมนของเราจริง
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const cors = {
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// CORS: เบราว์เซอร์เรียกฟังก์ชันนี้ได้เฉพาะจากเว็บของเราเอง
const ORIGINS = [env('SITE_URL') || 'https://horpak-beta.vercel.app', 'http://localhost:3000', ...env('ALLOWED_ORIGINS').split(',')]
  .map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const HOSTS = new Set(ORIGINS.map((o) => { try { return new URL(o).hostname; } catch { return ''; } }).filter(Boolean));
function withCors(req: Request, res: Response) {
  const origin = req.headers.get('Origin') ?? '';
  res.headers.set('Access-Control-Allow-Origin', ORIGINS.includes(origin) ? origin : ORIGINS[0]);
  res.headers.set('Vary', 'Origin');
  return res;
}

const handle = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!env('TURNSTILE_SECRET')) return json({ error: 'ระบบยืนยันว่าไม่ใช่บอทยังตั้งค่าไม่ครบ แจ้งทีมงานได้ที่หน้า "ขอความช่วยเหลือ"' }, 503);

  const auth = req.headers.get('Authorization') ?? '';
  const { data } = auth.startsWith('Bearer ') ? await admin.auth.getUser(auth.slice(7)) : { data: null };
  const uid = data?.user?.id;
  if (!uid) return json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, 401);

  const body = await req.json().catch(() => ({})) as { token?: string };
  const token = String(body.token ?? '');
  if (!token || token.length > 2048) return json({ error: 'กรุณาติ๊กช่องยืนยันว่าไม่ใช่บอท' }, 400);

  const form = new FormData();
  form.append('secret', env('TURNSTILE_SECRET'));
  form.append('response', token);
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (ip) form.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form }).catch(() => null);
  const out = r?.ok ? await r.json().catch(() => null) as { success?: boolean; hostname?: string; action?: string } | null : null;
  if (!out) return json({ error: 'ตรวจสอบไม่สำเร็จชั่วคราว ลองใหม่อีกครั้ง' }, 503);
  // token ต้องออกให้โดเมนของเรา และให้การจองเท่านั้น (กันเอา token จากเว็บอื่นหรือจากฟอร์มอื่นมาใช้)
  if (!out.success || (out.hostname && !HOSTS.has(out.hostname)) || (out.action && out.action !== 'booking')) {
    return json({ error: 'ยืนยันไม่ผ่าน ลองติ๊กช่องยืนยันใหม่อีกครั้ง' }, 400);
  }

  const { error } = await admin.from('captcha_passes').upsert({ user_id: uid, passed_at: new Date().toISOString() });
  if (error) return json({ error: 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง' }, 500);
  return json({ ok: true });
};

Deno.serve(async (req) => withCors(req, await handle(req)));
