// PDPA: ลบไฟล์ส่วนบุคคลตามกำหนด (ตัวตั้งเวลาเรียกทุกวัน) และลบข้อมูลผู้ใช้ตามคำขอ (แอดมินเรียก)
// ใช้สิทธิ์ระบบ (service role) เพราะต้องลบไฟล์ใน storage และลบบัญชี auth
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const BUCKETS = ['room-photos', 'id-verification', 'slips'];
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

async function deleteUser(req: Request, body: { user_id?: string; confirm_email?: string }) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'ต้องเข้าสู่ระบบ' }, 401);
  const asUser = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: me } = await asUser.auth.getUser(auth.slice(7));
  const { data: isAdmin } = await asUser.rpc('is_admin');
  if (!me?.user || isAdmin !== true) return json({ error: 'เฉพาะแอดมินที่ยืนยัน 2 ชั้นแล้ว' }, 403);

  const uid = body.user_id ?? '';
  if (!/^[0-9a-f-]{36}$/.test(uid)) return json({ error: 'รหัสผู้ใช้ไม่ถูกต้อง' }, 400);
  if (uid === me.user.id) return json({ error: 'ลบบัญชีตัวเองไม่ได้' }, 400);
  const { data: target, error: te } = await admin.auth.admin.getUserById(uid);
  if (te || !target?.user) return json({ error: 'ไม่พบผู้ใช้นี้' }, 404);
  if ((target.user.email ?? '').toLowerCase() !== (body.confirm_email ?? '').trim().toLowerCase())
    return json({ error: 'อีเมลยืนยันไม่ตรงกับบัญชีนี้' }, 400);

  // 1) ฐานข้อมูล: กันลบแอดมิน, ตัดความเชื่อมโยงรายการเงิน, บันทึกประวัติ
  const { data: summary, error: de } = await admin.rpc('pdpa_delete_user_db', { p_user: uid, p_actor: me.user.id });
  if (de) return json({ error: de.message }, 400);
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
  if (ue) return json({ error: `ลบไฟล์แล้ว แต่ลบบัญชีไม่สำเร็จ: ${ue.message} (กดลบอีกครั้งได้)` }, 500);
  return json({ ok: true, files, ...(summary as object) });
}

const handle = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === 'purge') {
      const { data: ok } = await admin.rpc('pdpa_cron_key_ok', { p_key: req.headers.get('x-cron-key') ?? '' });
      if (ok !== true) return json({ error: 'forbidden' }, 403);
      return json(await purge());
    }
    if (body.action === 'delete_user') return await deleteUser(req, body);
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
};

Deno.serve(async (req) => withCors(req, await handle(req)));
