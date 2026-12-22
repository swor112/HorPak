// ตรวจสลิปค่าจองห้องกับ SlipOK แล้วยืนยันการจองให้อัตโนมัติ
//
// หน้าเว็บเรียก: supabase.functions.invoke('slip', { body: { request_id, slip_path } })
//   (อัปโหลดสลิปเข้า bucket "slips" ที่ <uid>/... ก่อน)
// ผลลัพธ์: { status: 'open' }     สลิปถูกต้อง จองสำเร็จ
//         { status: 'pending' }  ตรวจอัตโนมัติไม่ได้ตอนนี้ ส่งให้ทีมงานตรวจเอง
//         { status: 'refund' }   เงินเข้าแล้วแต่ห้องไม่ว่าง ระบบเปิดเรื่องคืนเงินให้
//         { error }              สลิปไม่ผ่าน (ยอดไม่ตรง / สลิปซ้ำ / บัญชีผู้รับไม่ใช่ของเว็บ / ไม่ใช่สลิป)
//
// ค่าลับตั้งใน Supabase > Edge Functions > Secrets:
//   SLIPOK_BRANCH_ID   รหัสสาขาจากหน้า SlipOK (ตัวเลขท้าย URL ของ API)
//   SLIPOK_API_KEY     API key ของสาขานั้น
//   PROMPTPAY_ID       (ไม่บังคับ) เลขพร้อมเพย์ที่รับเงิน ใช้เทียบบัญชีผู้รับในสลิปอีกชั้น
//                      ไม่ตั้ง = ใช้เลขเดียวกับ NEXT_PUBLIC_PROMPTPAY_ID ด้านล่าง (เลขนี้เปิดเผยอยู่แล้วในหน้าชำระเงิน)
// ตั้งบัญชีรับเงิน (พร้อมเพย์เดียวกับ NEXT_PUBLIC_PROMPTPAY_ID) ในหน้า SlipOK ด้วย SlipOK จะตรวจบัญชีผู้รับให้
// ถ้ายังไม่ตั้งค่า SlipOK ระบบยังใช้ได้: ทุกสลิปจะไปรอทีมงานตรวจในหน้าแอดมิน
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsFor, DAILY_LIMIT, isSlipPathOk, overQuota, parseOrigins } from '../_shared/guards.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
// CORS: ตอบเฉพาะโดเมนเว็บของเรา (ตั้ง secret ALLOWED_ORIGINS คั่นด้วย , ถ้าเพิ่มโดเมนใหม่)
const ORIGINS = parseOrigins(env('ALLOWED_ORIGINS'));
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** ข้อความ error จากฐานข้อมูล: ส่งให้ผู้ใช้เห็นเฉพาะข้อความที่เราเขียนเอง (raise exception = P0001)
 *  error อื่น (ชื่อ constraint/ตาราง) เก็บไว้ใน log ฝั่งเซิร์ฟเวอร์ ไม่ส่งออกไป */
function dbMsg(e: { code?: string; message: string }): string {
  if (e.code === 'P0001') return e.message;
  console.error('slip: booking_record_slip failed', e.code);
  return 'ระบบตรวจสลิปขัดข้อง ลองใหม่อีกครั้ง หรือติดต่อทีมงาน';
}


/** รหัส error ของ SlipOK ที่แปลว่า "สลิปนี้ไม่ผ่านแน่นอน" → แจ้งผู้ใช้ให้แก้ (รหัสอื่นส่งให้ทีมงานตรวจเอง) */
const HARD_FAIL: Record<number, string> = {
  1006: 'รูปสลิปไม่ถูกต้อง ลองแนบรูปสลิปที่ชัดขึ้น',
  1007: 'ไม่พบ QR Code ในรูป กรุณาแนบสลิปโอนเงินตัวจริงจากแอปธนาคาร (ไม่ตัด QR ออก)',
  1008: 'QR ในรูปไม่ใช่สลิปโอนเงิน',
  1011: 'ไม่พบรายการโอนนี้ในระบบธนาคาร หรือสลิปเก่าเกินไป',
  1012: 'สลิปนี้เคยใช้ไปแล้ว',
  1013: 'ยอดเงินในสลิปไม่ตรงกับค่าจอง',
  1014: 'บัญชีผู้รับในสลิปไม่ใช่บัญชีของ INROOM กรุณาสแกน QR ในหน้าชำระเงินแล้วโอนใหม่',
};

/** เลขพร้อมเพย์ของเว็บ (ตรงกับ NEXT_PUBLIC_PROMPTPAY_ID) · ถ้าเปลี่ยนเลข ให้แก้ทั้งสองที่หรือตั้ง secret PROMPTPAY_ID */
const PROMPTPAY_DEFAULT = '0630344102';

/** ตัวเลขที่เห็นในเลขบัญชีผู้รับของสลิป (ปิดบางหลักเป็น x) ตรงกับเลขพร้อมเพย์ของเว็บไหม (เทียบจากท้าย)
 *  'match' = หลักที่เห็นตรงทั้งหมดและเห็นอย่างน้อย 4 หลัก · 'mismatch' = มีหลักที่ไม่ตรง · 'unknown' = ข้อมูลไม่พอ */
function maskedMatch(masked: unknown, id: string): 'match' | 'mismatch' | 'unknown' {
  const m = String(masked ?? '').toLowerCase().replace(/[^0-9x]/g, '');
  const want = id.replace(/[^0-9]/g, '');
  if (!m || !want || m.length !== want.length) return 'unknown';
  let seen = 0;
  for (let i = 1; i <= m.length; i++) {
    const c = m[m.length - i];
    if (c === 'x') continue;
    if (c !== want[want.length - i]) return 'mismatch';
    seen++;
  }
  return seen >= 4 ? 'match' : 'unknown';
}

/** บัญชีผู้รับในสลิปเป็นพร้อมเพย์ของเว็บไหม (ไม่พึ่งการตั้งค่าในหน้า SlipOK อย่างเดียว) */
function receiverCheck(receiver: any): 'match' | 'mismatch' | 'unknown' {
  const id = env('PROMPTPAY_ID') || PROMPTPAY_DEFAULT;
  // ชี้ขาดด้วยเลขพร้อมเพย์ (proxy) · เลขบัญชีธนาคารที่ผูกไว้อาจไม่ใช่เลขเดียวกัน จึงใช้ได้แค่ยืนยันว่าตรง ไม่ใช้ปฏิเสธ
  const proxy = maskedMatch(receiver?.proxy?.value, id);
  if (proxy !== 'unknown') return proxy;
  return maskedMatch(receiver?.account?.value, id) === 'match' ? 'match' : 'unknown';
}

async function caller(req: Request) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const { data } = await admin.auth.getUser(auth.slice(7));
  return data?.user?.id ?? null;
}

/** ตรวจหัวไฟล์ (magic bytes) ว่าเป็นรูป JPEG / PNG / WebP จริง ไม่เชื่อนามสกุลหรือ content-type */
function isImageBytes(b: Uint8Array): boolean {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return true;
  const a = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  return b.length >= 12 && a(0, 4) === 'RIFF' && a(8, 4) === 'WEBP';
}

/** บันทึกผลของการส่งตรวจครั้งนี้ลงแถวที่จองโควตาไว้ (ดู handle) */
type Ctx = { user: string; requestId: number; slot: number };
async function log(c: Ctx, result: string, code: number | null, message: string) {
  await admin.from('slip_checks').update({ result, code, message: message.slice(0, 500) }).eq('id', c.slot);
}

/** บันทึกสลิปผ่านฟังก์ชันในฐานข้อมูล (ฐานข้อมูลตรวจซ้ำว่าเป็นคำขอของคนนี้ ยอดตรง และสลิปไม่ซ้ำ) */
async function record(c: Ctx, path: string, auto: boolean, transRef?: string, amount?: number, check?: unknown) {
  return await admin.rpc('booking_record_slip', {
    p_user: c.user, p_request_id: c.requestId, p_slip_path: path, p_auto: auto,
    p_trans_ref: transRef ?? null, p_amount: amount ?? null, p_check: check ?? null,
  });
}

/** SlipOK ใช้ไม่ได้ตอนนี้ → ส่งให้ทีมงานตรวจเอง */
async function toManual(c: Ctx, path: string, why: string, code: number | null) {
  const { data, error } = await record(c, path, false);
  if (error) {
    await log(c, 'error', code, `${why} · ${error.message}`);
    return json({ error: dbMsg(error) }, 400);
  }
  await log(c, 'pending', code, why);
  return json({ status: 'pending', payment_id: (data as { payment_id: number }).payment_id });
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok');
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const user = await caller(req);
  if (!user) return json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, 401);
  const raw = await req.json().catch(() => null);
  const body = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as { request_id?: unknown; slip_path?: unknown };
  const requestId = typeof body.request_id === 'number' || typeof body.request_id === 'string' ? Number(body.request_id) : NaN;
  const path = body.slip_path;
  if (!Number.isSafeInteger(requestId) || requestId <= 0 || !isSlipPathOk(path, user)) return json({ error: 'ข้อมูลไม่ถูกต้อง ลองใหม่อีกครั้ง' }, 400);

  const { data: rq } = await admin.from('requests').select('id,student_id,status,expire_reason,student_fee').eq('id', requestId).maybeSingle();
  if (!rq || rq.student_id !== user) return json({ error: 'ไม่พบการจองนี้' }, 404);
  if (rq.status === 'open') return json({ status: 'open' });
  if (!(rq.status === 'stpay' || (rq.status === 'expired' && rq.expire_reason === 'student'))) {
    return json({ error: 'การจองนี้หมดเวลาชำระแล้ว กดจองใหม่ได้' }, 400);
  }

  // จองโควตาก่อนแล้วค่อยนับ (insert ก่อน count) → ยิงพร้อมกันหลายคำขอก็ผ่านได้ไม่เกิน DAILY_LIMIT ครั้ง
  // (ถ้านับก่อนแล้วบันทึกทีหลัง คำขอที่ยิงพร้อมกันจะเห็นยอดเดิมทั้งหมดและเรียก SlipOK ได้ไม่จำกัด)
  const { data: slotRow, error: se } = await admin.from('slip_checks')
    .insert({ user_id: user, request_id: requestId, result: 'error', message: 'กำลังตรวจ' }).select('id').single();
  if (se || !slotRow) {
    console.error('slip: reserve quota failed', se?.code);
    return json({ error: 'ระบบตรวจสลิปขัดข้องชั่วคราว ลองใหม่ในอีกสักครู่' }, 503);
  }
  const c: Ctx = { user, requestId, slot: (slotRow as { id: number }).id };
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin.from('slip_checks').select('id', { count: 'exact', head: true }).eq('user_id', user).gte('created_at', since);
  if (overQuota(count)) {
    // คืนแถวที่จองไว้ ไม่ให้ครั้งที่ถูกปฏิเสธนับเป็นโควตา (แถวของครั้งที่ผ่านไม่เคยถูกลบ จึงยังผ่านได้ไม่เกิน DAILY_LIMIT)
    await admin.from('slip_checks').delete().eq('id', c.slot);
    return json({ error: `ส่งสลิปได้สูงสุด ${DAILY_LIMIT} ครั้งต่อวัน ติดต่อทีมงานที่หน้าขอความช่วยเหลือ` }, 429);
  }

  const file = await admin.storage.from('slips').download(path);
  if (file.error || !file.data) {
    await log(c, 'rejected', null, 'อ่านไฟล์สลิปไม่ได้');
    return json({ error: 'อ่านไฟล์สลิปไม่ได้ ลองแนบใหม่อีกครั้ง' }, 400);
  }
  // ไฟล์ที่ไม่ใช่รูปจริง (เช่น เปลี่ยนนามสกุลไฟล์อันตรายเป็น .jpg) → ลบทิ้ง ไม่ส่งต่อให้ใครเปิด
  if (!isImageBytes(new Uint8Array(await file.data.slice(0, 12).arrayBuffer()))) {
    await log(c, 'rejected', null, 'ไฟล์ไม่ใช่รูปภาพ');
    await admin.storage.from('slips').remove([path]);
    return json({ error: 'ไฟล์นี้ไม่ใช่รูปภาพ แนบรูปสลิป (JPG, PNG หรือ WebP) ใหม่อีกครั้ง' }, 400);
  }

  // ยังไม่ได้ตั้งค่า SlipOK → ทีมงานตรวจเอง (ต้องยังอยู่ในเวลาชำระ)
  if (!env('SLIPOK_BRANCH_ID') || !env('SLIPOK_API_KEY')) {
    if (rq.status !== 'stpay') {
      await log(c, 'rejected', null, 'หมดเวลาชำระ และยังไม่ได้ตั้งค่า SlipOK');
      return json({ error: 'การจองนี้หมดเวลาชำระแล้ว กดจองใหม่ได้' }, 400);
    }
    return toManual(c, path, 'ยังไม่ได้ตั้งค่า SlipOK', null);
  }

  const form = new FormData();
  form.append('files', file.data, path.split('/').pop() || 'slip.jpg');
  form.append('amount', String(rq.student_fee));
  form.append('log', 'true'); // ให้ SlipOK จำสลิปไว้ ใช้ซ้ำจะได้ error 1012

  let res: Response; let out: any;
  try {
    res = await fetch(`https://api.slipok.com/api/line/apikey/${encodeURIComponent(env('SLIPOK_BRANCH_ID'))}`, {
      method: 'POST', headers: { 'x-authorization': env('SLIPOK_API_KEY') }, body: form,
      signal: AbortSignal.timeout(20_000),
    });
    out = await res.json().catch(() => ({}));
  } catch (e) {
    // เก็บแค่ชื่อชนิด error ไม่เก็บข้อความเต็ม (อาจมี URL/รายละเอียดการเชื่อมต่อ)
    const why = `เชื่อมต่อ SlipOK ไม่ได้: ${e instanceof Error ? e.name : 'unknown'}`;
    if (rq.status !== 'stpay') {
      await log(c, 'error', null, why);
      return json({ error: 'ระบบตรวจสลิปไม่ตอบ ลองใหม่อีกครั้ง' }, 503);
    }
    return toManual(c, path, why, null);
  }

  const d = out?.data;
  if (res.ok && out?.success && d?.success) {
    // เทียบยอดจริง ไม่ปัดเศษ (99.50 ต้องไม่ผ่านค่าจอง 100) · ยอดที่ใช้เทียบมาจากฐานข้อมูลเสมอ ไม่รับจากหน้าเว็บ
    const amount = Number(d.amount);
    if (!Number.isFinite(amount) || amount !== rq.student_fee) {
      await log(c, 'rejected', 1013, `ยอดในสลิป ${d.amount}`);
      await admin.storage.from('slips').remove([path]);
      return json({ error: `ยอดเงินในสลิป (${d.amount} บาท) ไม่ตรงกับค่าจอง ${rq.student_fee} บาท` }, 400);
    }
    const recv = receiverCheck(d.receiver);
    if (recv === 'mismatch') {
      await log(c, 'rejected', 1014, `ผู้รับในสลิป ${JSON.stringify(d.receiver ?? null)}`);
      await admin.storage.from('slips').remove([path]);
      return json({ error: HARD_FAIL[1014], code: 1014 }, 400);
    }
    // ไม่มีเลขอ้างอิงธุรกรรม = กันสลิปซ้ำด้วย unique index ไม่ได้ → ไม่อนุมัติอัตโนมัติ
    const transRef = String(d.transRef ?? '').trim();
    if (recv === 'unknown' || !transRef) {
      // ยืนยันบัญชีผู้รับเองไม่ได้ → ไม่อนุมัติอัตโนมัติ ให้ทีมงานตรวจ
      if (rq.status !== 'stpay') {
        await log(c, 'rejected', null, 'ยืนยันสลิปอัตโนมัติไม่ได้ และหมดเวลาชำระ');
        return json({ error: 'ระบบยืนยันบัญชีผู้รับไม่ได้ กรุณาติดต่อทีมงานที่หน้าขอความช่วยเหลือ' }, 400);
      }
      return toManual(c, path, transRef ? 'ยืนยันบัญชีผู้รับไม่ได้ (ข้อมูลในสลิปไม่พอ)' : 'สลิปไม่มีเลขอ้างอิงธุรกรรม', null);
    }
    const check = {
      transRef, amount: d.amount, transDate: d.transDate, transTime: d.transTime,
      sendingBank: d.sendingBank, receivingBank: d.receivingBank,
      sender: d.sender?.displayName ?? d.sender?.name ?? null, receiver: d.receiver?.displayName ?? d.receiver?.name ?? null,
    };
    const { data, error } = await record(c, path, true, transRef, amount, check);
    if (error) {
      await log(c, 'rejected', null, error.message);
      return json({ error: dbMsg(error) }, 400);
    }
    await log(c, 'approved', null, transRef);
    return json(data);
  }

  const code = Number(out?.code) || null;
  if (code && HARD_FAIL[code]) {
    await log(c, 'rejected', code, String(out?.message ?? ''));
    await admin.storage.from('slips').remove([path]);
    return json({ error: code === 1013 ? `${HARD_FAIL[code]} (ต้องโอน ${rq.student_fee} บาทพอดี)` : HARD_FAIL[code], code }, 400);
  }
  // ธนาคารล่าช้า / โควตาหมด / SlipOK ขัดข้อง → ทีมงานตรวจเอง
  const why = `SlipOK ${res.status} ${code ?? ''} ${out?.message ?? ''}`.trim();
  if (rq.status !== 'stpay') {
    await log(c, 'error', code, why);
    return json({ error: 'ระบบตรวจสลิปขัดข้องชั่วคราว ลองใหม่ในอีกสักครู่' }, 503);
  }
  return toManual(c, path, why, code);
}

Deno.serve(async (req) => {
  let res: Response;
  try {
    res = await handle(req);
  } catch (e) {
    // ไม่ส่งรายละเอียดภายใน (stack, ข้อความจากไลบรารี) ให้ผู้ใช้ · เก็บแค่ชนิด error ใน log ของฟังก์ชัน
    console.error('slip: unhandled', e instanceof Error ? e.name : typeof e);
    res = json({ error: 'ระบบตรวจสลิปขัดข้องชั่วคราว ลองใหม่ในอีกสักครู่' }, 500);
  }
  for (const [k, v] of Object.entries(corsFor(req.headers.get('Origin'), ORIGINS))) res.headers.set(k, v);
  return res;
});
