// LINE: เชื่อมบัญชี LINE ของคนลงประกาศ, แจ้งเตือนเมื่อมีคนขอห้อง, แอดมินส่งข้อความเอง, รับ webhook เพิ่ม/บล็อกเพื่อน
// ค่าลับตั้งใน Supabase > Edge Functions > Secrets:
//   LINE_LOGIN_CHANNEL_ID, LINE_LOGIN_CHANNEL_SECRET   (LINE Login channel)
//   LINE_MESSAGING_TOKEN, LINE_MESSAGING_SECRET        (Messaging API channel ของ LINE OA "หอชัวร์")
//   SITE_URL (ไม่ใส่ก็ได้ ค่าเริ่มต้น https://horpak-beta.vercel.app)
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const SITE = env('SITE_URL') || 'https://horpak-beta.vercel.app';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const cors = {
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// CORS: เบราว์เซอร์เรียกฟังก์ชันนี้ได้เฉพาะจากเว็บของเราเอง (เดิมเปิด '*' ให้ทุกเว็บ)
//   ค่าเริ่มต้น = SITE_URL (หรือ https://horpak-beta.vercel.app) + http://localhost:3000
//   เพิ่มโดเมนอื่น (เช่นโดเมนจริง, preview ของ Vercel) ใน secret ALLOWED_ORIGINS คั่นด้วยจุลภาค
//   ผู้ที่เรียกจากเซิร์ฟเวอร์ (LINE webhook, ตัวตั้งเวลา, ฐานข้อมูล) ไม่เกี่ยวกับ CORS จึงไม่กระทบ
const ORIGINS = [Deno.env.get('SITE_URL') || 'https://horpak-beta.vercel.app', 'http://localhost:3000', ...(Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',')]
  .map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
function withCors(req: Request, res: Response) {
  const origin = req.headers.get('Origin') ?? '';
  res.headers.set('Access-Control-Allow-Origin', ORIGINS.includes(origin) ? origin : ORIGINS[0]);
  res.headers.set('Vary', 'Origin');
  return res;
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function push(to: string, text: string) {
  const r = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('LINE_MESSAGING_TOKEN')}` },
    body: JSON.stringify({ to, messages: [{ type: 'text', text }] }),
  });
  return r.ok ? null : `${r.status} ${await r.text()}`;
}

async function multicast(to: string[], text: string) {
  const r = await fetch('https://api.line.me/v2/bot/message/multicast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('LINE_MESSAGING_TOKEN')}` },
    body: JSON.stringify({ to, messages: [{ type: 'text', text }] }),
  });
  return r.ok ? null : `${r.status} ${await r.text()}`;
}

/** ผู้ใช้ที่ล็อกอินอยู่ (จาก JWT ที่หน้าเว็บส่งมา) + เป็นแอดมินหรือไม่ */
async function caller(req: Request) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await asUser.auth.getUser(auth.slice(7));
  if (!data?.user) return null;
  const { data: isAdmin } = await asUser.rpc('is_admin');
  return { id: data.user.id, isAdmin: isAdmin === true };
}

// ---------- มีคนจองและชำระค่าจองแล้ว: แจ้งเจ้าของประกาศ + ทีมงาน ให้ติดต่อผู้จองกลับ ----------
async function notifyRequest(requestId: number) {
  const { data: rq } = await admin.from('requests')
    .select('id,status,nickname,move_month,student_fee,discount_code,rooms(room_no,posts(dorm_name,kind,owner_id))').eq('id', requestId).maybeSingle();
  const room = (rq as any)?.rooms; const post = room?.posts;
  if (!rq || !post || rq.status !== 'open') return { skipped: 'not found or not paid' };
  const what = `${post.dorm_name} ห้อง ${room.room_no}${post.kind === 'resale' ? ' (ขายต่อสัญญา)' : ''}`;
  const who = `ผู้จอง: ${rq.nickname}${rq.move_month ? ` · ย้ายเข้า ${rq.move_month}` : ''}`;
  const targets: { id: string; line: string; text: string }[] = [];

  const { data: owner } = await admin.from('profiles').select('id,line_user_id').eq('id', post.owner_id).maybeSingle();
  if (owner?.line_user_id) targets.push({ id: owner.id, line: owner.line_user_id, text: [
    `มีคนจอง${post.kind === 'resale' ? 'สัญญาที่คุณขายต่อ' : 'ห้องของคุณ'}แล้ว`, what, who,
    `ผู้จองชำระค่าจอง ${rq.student_fee} บาทผ่านเว็บแล้ว (รหัสการจอง ${rq.discount_code})`,
    'ห้องขึ้น "ติดจอง" แล้ว ผู้จองเห็นเบอร์/LINE ของคุณและอาจติดต่อมา · ยอดนี้ใช้ลดค่าห้อง/ค่าสัญญาให้ผู้จอง',
    'ห้องเต็มขณะมีผู้จอง: กดสถานะ "เต็ม" ในหน้าประกาศของฉัน แล้วแจ้งลูกค้า ระบบคืนเงินให้ลูกค้าเอง',
    `ดูเบอร์และ LINE ของผู้จอง / เปลี่ยนสถานะห้อง: ${SITE}/seller`,
  ].join('\n') });

  const { data: admins } = await admin.from('profiles').select('id,line_user_id').eq('role', 'admin').eq('line_friend', true).not('line_user_id', 'is', null);
  for (const a of admins ?? []) if (a.id !== owner?.id) targets.push({ id: a.id, line: a.line_user_id!, text: [
    `[ทีมงาน] การจองใหม่ ชำระแล้ว ${rq.student_fee} บาท`, what, who, `รหัสการจอง ${rq.discount_code}`, `${SITE}/admin?tab=bookings`,
  ].join('\n') });

  if (!targets.length) return { skipped: 'nobody linked' };
  if (!env('LINE_MESSAGING_TOKEN')) {
    await admin.from('line_messages').insert(targets.map((t) => ({ kind: 'request', user_id: t.id, request_id: rq.id, body: t.text, status: 'skipped', error: 'ยังไม่ได้ตั้งค่า LINE_MESSAGING_TOKEN' })));
    return { skipped: 'not configured' };
  }
  let sent = 0;
  for (const t of targets) {
    const err = await push(t.line, t.text);
    if (!err) sent++;
    await admin.from('line_messages').insert({ kind: 'request', user_id: t.id, request_id: rq.id, body: t.text, status: err ? 'failed' : 'sent', error: err });
    if (err && /^(400|403)/.test(err)) await admin.from('profiles').update({ line_friend: false }).eq('id', t.id);
  }
  return { sent };
}

// ---------- เชื่อมบัญชี LINE (หลังผู้ใช้กดยอมรับในหน้า LINE Login) ----------
async function link(req: Request, body: { code?: string; redirect_uri?: string }) {
  const me = await caller(req);
  if (!me) return json({ error: 'ต้องเข้าสู่ระบบก่อน' }, 401);
  if (!env('LINE_LOGIN_CHANNEL_ID') || !env('LINE_LOGIN_CHANNEL_SECRET')) return json({ error: 'ระบบ LINE ยังไม่พร้อม ทีมงานกำลังตั้งค่า' }, 503);
  if (!body.code || !body.redirect_uri?.startsWith(SITE)) return json({ error: 'ข้อมูลไม่ถูกต้อง ลองกดเชื่อมต่อใหม่' }, 400);
  const tok = await fetch('https://api.line.me/oauth2/v2.1/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: body.code, redirect_uri: body.redirect_uri,
      client_id: env('LINE_LOGIN_CHANNEL_ID'), client_secret: env('LINE_LOGIN_CHANNEL_SECRET') }),
  });
  if (!tok.ok) return json({ error: 'LINE ไม่ยืนยันการเชื่อมต่อ ลองใหม่อีกครั้ง' }, 400);
  const t = await tok.json();
  const ver = await fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id_token: t.id_token, client_id: env('LINE_LOGIN_CHANNEL_ID') }),
  });
  if (!ver.ok) return json({ error: 'ตรวจสอบบัญชี LINE ไม่ผ่าน ลองใหม่อีกครั้ง' }, 400);
  const lineId = (await ver.json()).sub as string;
  const fr = await fetch('https://api.line.me/friendship/v1/status', { headers: { Authorization: `Bearer ${t.access_token}` } });
  const friend = fr.ok ? (await fr.json()).friendFlag === true : false;
  const { data: other } = await admin.from('profiles').select('id').eq('line_user_id', lineId).neq('id', me.id).maybeSingle();
  if (other) return json({ error: 'บัญชี LINE นี้เชื่อมกับบัญชีหอชัวร์อื่นอยู่แล้ว ใช้ได้ 1 LINE ต่อ 1 บัญชี' }, 409);
  const { error } = await admin.from('profiles').update({ line_user_id: lineId, line_linked_at: new Date().toISOString(), line_friend: friend }).eq('id', me.id);
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true, friend });
}

// ---------- แอดมินส่งข้อความเอง ----------
async function recipients(audience: string, userId?: string) {
  let q = admin.from('profiles').select('id,line_user_id').not('line_user_id', 'is', null).eq('line_friend', true).is('banned_at', null);
  if (audience === 'user') q = q.eq('id', userId ?? '');
  else if (audience === 'owner' || audience === 'resale') {
    const { data: posts } = await admin.from('posts').select('owner_id').eq('kind', audience === 'owner' ? 'rent' : 'resale').neq('status', 'closed');
    const ids = [...new Set((posts ?? []).map((p) => p.owner_id))];
    if (!ids.length) return [];
    q = q.in('id', ids);
  } else q = q.eq('verify_status', 'approved');
  const { data } = await q;
  return (data ?? []) as { id: string; line_user_id: string }[];
}

async function broadcast(req: Request, body: { audience?: string; user_id?: string; message?: string; preview?: boolean }) {
  const me = await caller(req);
  if (!me?.isAdmin) return json({ error: 'เฉพาะแอดมินที่ยืนยัน 2 ชั้นแล้ว' }, 403);
  const audience = ['owner', 'resale', 'sellers', 'user'].includes(body.audience ?? '') ? body.audience! : 'sellers';
  const list = await recipients(audience, body.user_id);
  if (body.preview) return json({ count: list.length });
  const text = (body.message ?? '').trim();
  if (!text || text.length > 1000) return json({ error: 'ข้อความต้องมี 1–1,000 ตัวอักษร' }, 400);
  if (!list.length) return json({ error: 'ไม่มีผู้รับที่เชื่อม LINE และเป็นเพื่อนกับ OA อยู่' }, 400);
  if (!env('LINE_MESSAGING_TOKEN')) return json({ error: 'ยังไม่ได้ตั้งค่า LINE_MESSAGING_TOKEN' }, 503);
  let sent = 0; const errors: string[] = [];
  for (let i = 0; i < list.length; i += 500) {
    const chunk = list.slice(i, i + 500);
    const err = await multicast(chunk.map((r) => r.line_user_id), text);
    if (err) errors.push(err); else sent += chunk.length;
    await admin.from('line_messages').insert(chunk.map((r) => ({ kind: 'admin', user_id: r.id, admin_id: me.id, body: text, status: err ? 'failed' : 'sent', error: err })));
  }
  await admin.from('admin_log').insert({ actor_id: me.id, action: 'line_broadcast', target: audience, detail: { sent, total: list.length, text } });
  return json({ ok: errors.length === 0, sent, total: list.length, errors });
}

async function quota(req: Request) {
  const me = await caller(req);
  if (!me?.isAdmin) return json({ error: 'เฉพาะแอดมิน' }, 403);
  if (!env('LINE_MESSAGING_TOKEN')) return json({ configured: false });
  const h = { Authorization: `Bearer ${env('LINE_MESSAGING_TOKEN')}` };
  const [q, c] = await Promise.all([
    fetch('https://api.line.me/v2/bot/message/quota', { headers: h }).then((r) => r.json()),
    fetch('https://api.line.me/v2/bot/message/quota/consumption', { headers: h }).then((r) => r.json()),
  ]);
  return json({ configured: true, limit: q.type === 'limited' ? q.value : null, used: c.totalUsage ?? 0 });
}

/** เทียบลายเซ็นแบบใช้เวลาเท่ากันทุกครั้ง (กันเดาลายเซ็นทีละตัวจากเวลาตอบกลับ) */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ---------- webhook จาก LINE OA: เพิ่มเพื่อน / บล็อก ----------
async function webhook(raw: string, signature: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('LINE_MESSAGING_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)))));
  if (!env('LINE_MESSAGING_SECRET') || !safeEqual(sig, signature)) return json({ error: 'bad signature' }, 401);
  for (const ev of JSON.parse(raw).events ?? []) {
    const uid = ev.source?.userId;
    if (!uid || (ev.type !== 'follow' && ev.type !== 'unfollow')) continue;
    await admin.from('profiles').update({ line_friend: ev.type === 'follow' }).eq('line_user_id', uid);
  }
  return json({ ok: true });
}

const handle = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const raw = await req.text();
    const signature = req.headers.get('x-line-signature');
    if (signature) return await webhook(raw, signature);
    const body = raw ? JSON.parse(raw) : {};
    if (body.action === 'notify_request') {
      const { data: ok } = await admin.rpc('line_key_ok', { p_key: req.headers.get('x-line-key') ?? '' });
      if (ok !== true) return json({ error: 'forbidden' }, 403);
      return json(await notifyRequest(Number(body.request_id)));
    }
    if (body.action === 'link') return await link(req, body);
    if (body.action === 'broadcast') return await broadcast(req, body);
    if (body.action === 'quota') return await quota(req);
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
};

Deno.serve(async (req) => withCors(req, await handle(req)));
