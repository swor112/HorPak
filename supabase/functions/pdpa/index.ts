// PDPA: ลบไฟล์ส่วนบุคคลตามกำหนด (ตัวตั้งเวลาเรียกทุกวัน) และลบข้อมูลผู้ใช้ตามคำขอ (แอดมินเรียก)
// ใช้สิทธิ์ระบบ (service role) เพราะต้องลบไฟล์ใน storage และลบบัญชี auth
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsFor, parseOrigins } from '../_shared/guards.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const BUCKETS = ['room-photos', 'id-verification', 'slips', 'chat-files'];
// CORS: ตอบเฉพาะโดเมนเว็บของเรา (ตั้ง secret ALLOWED_ORIGINS คั่นด้วย , ถ้าเพิ่มโดเมนใหม่)
// ตัวตั้งเวลา (purge) เรียกจากเซิร์ฟเวอร์ ไม่มี Origin จึงไม่กระทบ
const ORIGINS = parseOrigins(Deno.env.get('ALLOWED_ORIGINS'));
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

async function purge() {
  const { data: items, error } = await admin.rpc('pdpa_due_files');
  if (error) throw error;
  const list = (items ?? []) as { bucket: string; path: string; ref_kind: string; ref_id: number }[];
  for (const b of new Set(list.map((i) => i.bucket))) {
    const paths = list.filter((i) => i.bucket === b).map((i) => i.path);
    for (let k = 0; k < paths.length; k += 100) {
      const { error: re } = await admin.storage.from(b).remove(paths.slice(k, k + 100));
      if (re) throw re;
    }
  }
  const { error: me } = await admin.rpc('pdpa_mark_purged', { p_items: list.map(({ ref_kind, ref_id }) => ({ ref_kind, ref_id })) });
  if (me) throw me;
  return { purged: list.length };
}

async function deleteUser(req: Request, body: { user_id?: unknown; confirm_email?: unknown }) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'ต้องเข้าสู่ระบบ' }, 401);
  const asUser = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: me } = await asUser.auth.getUser(auth.slice(7));
  if (!me?.user) return json({ error: 'ต้องเข้าสู่ระบบ' }, 401);
  // is_admin() ในฐานข้อมูลตรวจทั้ง role = admin, ไม่ถูกระงับ และ JWT เป็น aal2 (ยืนยัน 2 ชั้น)
  const { data: isAdmin } = await asUser.rpc('is_admin');
  if (isAdmin !== true) return json({ error: 'เฉพาะแอดมินที่ยืนยัน 2 ชั้นแล้ว' }, 403);

  const uid = typeof body.user_id === 'string' ? body.user_id : '';
  if (typeof body.confirm_email !== 'string' || body.confirm_email.length > 320) return json({ error: 'อีเมลยืนยันไม่ถูกต้อง' }, 400);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uid)) return json({ error: 'รหัสผู้ใช้ไม่ถูกต้อง' }, 400);
  if (uid === me.user.id) return json({ error: 'ลบบัญชีตัวเองไม่ได้' }, 400);
  const { data: target, error: te } = await admin.auth.admin.getUserById(uid);
  if (te || !target?.user) return json({ error: 'ไม่พบผู้ใช้นี้' }, 404);
  if ((target.user.email ?? '').toLowerCase() !== body.confirm_email.trim().toLowerCase())
    return json({ error: 'อีเมลยืนยันไม่ตรงกับบัญชีนี้' }, 400);

  // 1) ฐานข้อมูล: กันลบแอดมิน, ตัดความเชื่อมโยงรายการเงิน, บันทึกประวัติ
  const { data: summary, error: de } = await admin.rpc('pdpa_delete_user_db', { p_user: uid, p_actor: me.user.id });
  // ส่งต่อเฉพาะข้อความที่เราเขียนเอง (raise exception = P0001) เช่น "ลบบัญชีแอดมินไม่ได้"
  if (de) {
    console.error('pdpa: delete_user_db failed', de.code);
    return json({ error: de.code === 'P0001' ? de.message : 'ลบข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง' }, 400);
  }
  // 2) ไฟล์ทั้งหมดในโฟลเดอร์ของผู้ใช้
  let files = 0;
  for (const b of BUCKETS) {
    for (;;) {
      const { data: objs, error: le } = await admin.storage.from(b).list(uid, { limit: 100 });
      if (le) throw le;
      if (!objs?.length) break;
      const { error: re } = await admin.storage.from(b).remove(objs.map((o) => `${uid}/${o.name}`));
      if (re) throw re;
      files += objs.length;
      if (objs.length < 100) break;
    }
  }
  // 3) บัญชี (ลบต่อเนื่อง: โปรไฟล์ ประกาศ คำขอ รีวิว ข้อความ การยืนยันตัวตน)
  const { error: ue } = await admin.auth.admin.deleteUser(uid);
  if (ue) {
    console.error('pdpa: auth deleteUser failed', ue.status ?? '');
    return json({ error: 'ลบไฟล์แล้ว แต่ลบบัญชีไม่สำเร็จ (กดลบอีกครั้งได้)' }, 500);
  }
  return json({ ok: true, files, ...(summary as object) });
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok');
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const raw = await req.json().catch(() => null);
    const body = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    if (body.action === 'purge') {
      const { data: ok } = await admin.rpc('pdpa_cron_key_ok', { p_key: req.headers.get('x-cron-key') ?? '' });
      if (ok !== true) return json({ error: 'forbidden' }, 403);
      return json(await purge());
    }
    if (body.action === 'delete_user') return await deleteUser(req, body as { user_id?: unknown; confirm_email?: unknown });
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    // ไม่ส่งข้อความภายใน (ชื่อ bucket, error ของ storage/ฐานข้อมูล) ให้ผู้เรียก
    console.error('pdpa: unhandled', e instanceof Error ? e.name : typeof e);
    return json({ error: 'ระบบขัดข้อง ลองใหม่อีกครั้ง' }, 500);
  }
}

Deno.serve(async (req) => {
  const res = await handle(req);
  for (const [k, v] of Object.entries(corsFor(req.headers.get('Origin'), ORIGINS, 'x-cron-key'))) res.headers.set(k, v);
  return res;
});
