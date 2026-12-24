// ตรวจสลิปค่าจองห้องกับ SlipOK แล้วยืนยันการจองให้อัตโนมัติ · เรียกได้ 3 แบบ
//
// 1) หน้าชำระเงิน: supabase.functions.invoke('slip', { body: { request_id, slip_path } })
//      (อัปโหลดสลิปเข้า bucket "slips" ที่ <uid>/... ก่อน)
//      { status: 'open' }                  สลิปถูกต้อง จองสำเร็จ
//      { status: 'pending', recheck_at }   ยังตัดสินไม่ได้ · มี recheck_at = ระบบจะตรวจซ้ำเองเวลานั้น · ไม่มี = รอทีมงานตรวจ
//      { status: 'refund' }                เงินเข้าแล้วแต่ห้องไม่ว่าง ผู้จองกดขอคืนเงินเต็มจำนวนที่หน้าการจองของฉัน
//      { error }                           สลิปไม่ผ่าน (ยอดไม่ตรง / สลิปซ้ำ / บัญชีผู้รับไม่ใช่ของเว็บ / ไม่ใช่สลิป)
// 2) ตัวตั้งเวลาในฐานข้อมูล (งาน horpak-slip-recheck): header x-cron-key → ตรวจซ้ำสลิปที่ถึงเวลา
// 3) หน้าแอดมิน แท็บตรวจสลิป: { body: { action: 'status' } } → รหัส SlipOK ใช้ได้ไหม เหลือโควตาเท่าไร
//
// ค่าลับตั้งใน Supabase > Edge Functions > Secrets:
//   SLIPOK_BRANCH_ID   รหัสสาขาจากหน้า SlipOK (ตัวเลขท้าย URL ของ API)
//   SLIPOK_API_KEY     API key ของสาขานั้น
//   PROMPTPAY_ID       (ไม่บังคับ) เลขพร้อมเพย์ที่รับเงิน ใช้เทียบบัญชีผู้รับในสลิปอีกชั้น
//                      ไม่ตั้ง = ใช้เลขเดียวกับ NEXT_PUBLIC_PROMPTPAY_ID ด้านล่าง (เลขนี้เปิดเผยอยู่แล้วในหน้าชำระเงิน)
//   RECEIVER_ACCOUNT   (ไม่บังคับ) เลขบัญชีธนาคารที่ผูกพร้อมเพย์นี้ไว้ ใช้ยืนยันสลิปที่แสดงแต่เลขบัญชี ไม่แสดงเลขพร้อมเพย์
// ผูกบัญชีรับเงิน (พร้อมเพย์เดียวกับ NEXT_PUBLIC_PROMPTPAY_ID) ในหน้า SlipOK ด้วย SlipOK จะตรวจบัญชีผู้รับให้
// ถ้ายังไม่ตั้งค่า SlipOK ระบบยังใช้ได้: ทุกสลิปจะไปรอทีมงานตรวจในหน้าแอดมิน
//
// Deploy แบบ verify_jwt = false (supabase/config.toml) เพราะตัวตั้งเวลาไม่มี JWT · ฟังก์ชันตรวจผู้เรียกเองทั้ง 3 แบบ
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsFor, DAILY_LIMIT, isSlipPathOk, overQuota, parseOrigins } from '../_shared/guards.ts';
import { type Final, judge, quotaStatus, type Receiver, reject, type Verdict } from '../_shared/slipok.ts';

const SLIPOK = 'https://api.slipok.com/api/line/apikey';
/** เลขพร้อมเพย์ของเว็บ (ตรงกับ NEXT_PUBLIC_PROMPTPAY_ID) · ถ้าเปลี่ยนเลข ให้แก้ทั้งสองที่หรือตั้ง secret PROMPTPAY_ID */
const PROMPTPAY_DEFAULT = '0630344102';

const env = (k: string) => (Deno.env.get(k) ?? '').trim();
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
// CORS: ตอบเฉพาะโดเมนเว็บของเรา (ตั้ง secret ALLOWED_ORIGINS คั่นด้วย , ถ้าเพิ่มโดเมนใหม่)
const ORIGINS = parseOrigins(env('ALLOWED_ORIGINS'));
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/* ---------- SlipOK ---------- */

const own = (): Receiver => ({ promptpay: env('PROMPTPAY_ID') || PROMPTPAY_DEFAULT, account: env('RECEIVER_ACCOUNT') });
/** รหัสจาก SlipOK เป็นอักษรอังกฤษกับตัวเลขล้วน · ตัดช่องว่างและอักขระล่องหนที่ติดมาตอนคัดลอก */
const code = (k: 'SLIPOK_BRANCH_ID' | 'SLIPOK_API_KEY') => env(k).replace(/[^\x21-\x7e]/g, '');
const missing = () => (['SLIPOK_BRANCH_ID', 'SLIPOK_API_KEY'] as const).filter((k) => !code(k));
const errName = (e: unknown) => (e instanceof Error ? e.name : 'unknown'); // เก็บแค่ชนิด error ข้อความเต็มอาจมี URL หรือรายละเอียดการเชื่อมต่อ

/** เรียก SlipOK · ถ้าวางรหัสสาขามาทั้ง URL ใช้เฉพาะตัวท้าย */
async function slipok(path: string, ms: number, body?: FormData) {
  const branch = code('SLIPOK_BRANCH_ID').replace(/\/+$/, '').split('/').pop() ?? '';
  const res = await fetch(`${SLIPOK}/${encodeURIComponent(branch)}${path}`, {
    method: body ? 'POST' : 'GET', headers: { 'x-authorization': code('SLIPOK_API_KEY') }, body, signal: AbortSignal.timeout(ms),
  });
  return { http: res.status, out: await res.json().catch(() => null) };
}

/** ส่งสลิปให้ SlipOK ตรวจ แล้วสรุปว่าต้องทำอะไรต่อ */
async function ask(c: Ctx, file: Blob, path: string): Promise<Final> {
  if (missing().length) return { act: 'manual', code: null, transRef: '', why: 'ยังไม่ได้ตั้งค่า SlipOK' };
  const form = new FormData();
  form.append('files', file, path.split('/').pop() || 'slip.jpg');
  form.append('amount', String(c.fee));
  form.append('log', 'true'); // ให้ SlipOK เทียบบัญชีรับเงินที่ผูกไว้ และจำสลิปไว้ ใช้ซ้ำจะได้ 1012
  let v: Verdict;
  try {
    const { http, out } = await slipok('', 20_000, form);
    v = judge(http, out, { fee: c.fee, ref: `HS${c.requestId}` }, own());
  } catch (e) {
    return { act: 'retry', code: null, minutes: 3, why: `เชื่อมต่อ SlipOK ไม่ได้ (${errName(e)})` };
  }
  if (v.act !== 'seen') return v;
  // SlipOK เคยตรวจสลิปนี้แล้ว: เคยใช้จองจริง = สลิปซ้ำ · ไม่เคยใช้ = ระบบเราล่มก่อนบันทึกรอบแรก ลูกค้าจ่ายจริง ห้ามปฏิเสธ
  return await checkedButUnused(c, v.transRef)
    ? { act: 'manual', code: 1012, transRef: v.transRef, why: 'SlipOK แจ้งว่าเคยตรวจสลิปนี้แล้ว แต่ในเว็บยังไม่มีการชำระด้วยสลิปนี้ (ระบบอาจล่มระหว่างบันทึก)' }
    : reject(1012, `HS${c.requestId}`);
}

/* ---------- ฐานข้อมูล ---------- */

/** การตรวจ 1 ครั้ง · slot = แถวใน slip_checks ที่บันทึกผลของครั้งนี้ */
type Ctx = { user: string; requestId: number; fee: number; slot: number };
async function log(c: Ctx, result: 'approved' | 'pending' | 'rejected' | 'error', code: number | null, message: string) {
  await admin.from('slip_checks').update({ result, code, message: message.slice(0, 500) }).eq('id', c.slot);
}
async function openSlot(user: string | null, requestId: number, message: string): Promise<number | null> {
  const { data, error } = await admin.from('slip_checks').insert({ user_id: user, request_id: requestId, result: 'error', message }).select('id').single();
  if (error) console.error('slip: open slot failed', error.code);
  return (data as { id: number } | null)?.id ?? null;
}

/** บันทึกสลิปผ่านฟังก์ชันในฐานข้อมูล (ฐานข้อมูลตรวจซ้ำว่าเป็นคำขอของคนนี้ ยอดตรง และสลิปไม่ซ้ำ) */
async function record(c: Ctx, path: string, auto: boolean, transRef: string | null, amount: number | null, check: unknown) {
  return await admin.rpc('booking_record_slip', {
    p_user: c.user, p_request_id: c.requestId, p_slip_path: path, p_auto: auto, p_trans_ref: transRef, p_amount: amount, p_check: check,
  });
}

/** ตั้งเวลาตรวจซ้ำ · minutes = null เลิกตรวจซ้ำแล้วรอทีมงาน · คืนเวลาที่จะตรวจซ้ำ (ครบจำนวนครั้งแล้ว = null) */
async function setRecheck(paymentId: number, check: { note: string; transRef?: string }, minutes: number | null): Promise<string | null> {
  const { data, error } = await admin.rpc('slip_recheck_set', { p_payment_id: paymentId, p_check: check, p_minutes: minutes });
  if (error) console.error('slip: set recheck failed', error.code);
  return error ? null : (data as string | null);
}

/** SlipOK เคยตรวจสลิปนี้แล้ว (1012) · true = ยังไม่เคยใช้จองจริง หรือยืนยันไม่ได้ว่าเคยใช้ */
async function checkedButUnused(c: Ctx, transRef: string): Promise<boolean> {
  if (/^[A-Za-z0-9]{6,100}$/.test(transRef)) {
    const { data, error } = await admin.from('payments').select('id').ilike('slip_trans_ref', transRef).limit(1);
    return !!error || data.length === 0;
  }
  // SlipOK ไม่บอกเลขอ้างอิง: ดูว่าการจองนี้มีรอบก่อนที่ตรวจไม่จบไหม (รอบนั้น SlipOK อาจจำสลิปไว้แล้ว)
  const { data, error } = await admin.from('slip_checks').select('id').eq('request_id', c.requestId).in('result', ['error', 'pending']).neq('id', c.slot).limit(1);
  return !!error || data.length > 0;
}

/** ข้อความ error จากฐานข้อมูล: ส่งให้ผู้ใช้เห็นเฉพาะข้อความที่เราเขียนเอง (raise exception = P0001)
 *  error อื่น (ชื่อ constraint/ตาราง) เก็บไว้ใน log ฝั่งเซิร์ฟเวอร์ ไม่ส่งออกไป */
function dbMsg(e: { code?: string; message: string }): string {
  if (e.code === 'P0001') return e.message;
  console.error('slip: booking_record_slip failed', e.code);
  return 'ระบบตรวจสลิปขัดข้อง ลองใหม่อีกครั้ง หรือติดต่อทีมงาน';
}

/** ตรวจหัวไฟล์ (magic bytes) ว่าเป็นรูป JPEG / PNG / WebP จริง ไม่เชื่อนามสกุลหรือ content-type */
function isImageBytes(b: Uint8Array): boolean {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return true;
  const a = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  return b.length >= 12 && a(0, 4) === 'RIFF' && a(8, 4) === 'WEBP';
}

/* ---------- 1) ผู้จองส่งสลิป ---------- */

async function submit(user: string, body: Record<string, unknown>): Promise<Response> {
  const requestId = typeof body.request_id === 'number' || typeof body.request_id === 'string' ? Number(body.request_id) : NaN;
  const path = body.slip_path;
  if (!Number.isSafeInteger(requestId) || requestId <= 0 || !isSlipPathOk(path, user)) return json({ error: 'ข้อมูลไม่ถูกต้อง ลองใหม่อีกครั้ง' }, 400);

  const { data: rq } = await admin.from('requests').select('id,student_id,status,expire_reason,student_fee').eq('id', requestId).maybeSingle();
  if (!rq || rq.student_id !== user) return json({ error: 'ไม่พบการจองนี้' }, 404);
  if (rq.status === 'open') return json({ status: 'open' });
  // หมดเวลาเพราะยังไม่ชำระ ยังรับสลิป (โอนไปแล้วแต่ส่งช้า) · ห้องว่างอยู่ = จองให้ ไม่ว่าง = ให้ขอคืนเงิน
  if (!(rq.status === 'stpay' || (rq.status === 'expired' && rq.expire_reason === 'student'))) {
    return json({ error: 'การจองนี้หมดเวลาชำระแล้ว กดจองใหม่ได้' }, 400);
  }

  // จองโควตาก่อนแล้วค่อยนับ (insert ก่อน count) → ยิงพร้อมกันหลายคำขอก็ผ่านได้ไม่เกิน DAILY_LIMIT ครั้ง
  // (ถ้านับก่อนแล้วบันทึกทีหลัง คำขอที่ยิงพร้อมกันจะเห็นยอดเดิมทั้งหมดและเรียก SlipOK ได้ไม่จำกัด)
  const slot = await openSlot(user, requestId, 'กำลังตรวจ');
  if (!slot) return json({ error: 'ระบบตรวจสลิปขัดข้องชั่วคราว ลองใหม่ในอีกสักครู่' }, 503);
  const c: Ctx = { user, requestId, fee: rq.student_fee, slot };
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin.from('slip_checks').select('id', { count: 'exact', head: true }).eq('user_id', user).gte('created_at', since);
  if (overQuota(count)) {
    // คืนแถวที่จองไว้ ไม่ให้ครั้งที่ถูกปฏิเสธนับเป็นโควตา (แถวของครั้งที่ผ่านไม่เคยถูกลบ จึงยังผ่านได้ไม่เกิน DAILY_LIMIT)
    await admin.from('slip_checks').delete().eq('id', slot);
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

  const v = await ask(c, file.data, path);
  if (v.act === 'reject') {
    await log(c, 'rejected', v.code, v.why);
    await admin.storage.from('slips').remove([path]);
    return json({ error: v.error, code: v.code }, 400);
  }
  if (v.act === 'approve') {
    const { data, error } = await record(c, path, true, v.transRef, v.amount, v.check);
    if (error) {
      // 'error' = ตรวจผ่านแล้วแต่บันทึกไม่ได้ · รอบหน้า SlipOK จะตอบ 1012 (ดู checkedButUnused)
      await log(c, error.code === 'P0001' ? 'rejected' : 'error', null, error.message);
      return json({ error: dbMsg(error) }, 400);
    }
    await log(c, 'approved', null, v.transRef);
    return json(data);
  }

  // ยังตัดสินไม่ได้ → เก็บสลิปไว้รอตรวจ (ห้องที่ยังไม่หมดเวลาจะถูกล็อกไว้จนรู้ผล)
  const check = { note: v.why, ...(v.act === 'manual' && v.transRef ? { transRef: v.transRef } : {}) };
  const { data, error } = await record(c, path, false, null, null, check);
  if (error) {
    await log(c, 'error', v.code, `${v.why} · ${error.message}`);
    return json({ error: dbMsg(error) }, 400);
  }
  const paymentId = (data as { payment_id: number }).payment_id;
  const recheckAt = v.act === 'retry' ? await setRecheck(paymentId, check, v.minutes) : null;
  await log(c, 'pending', v.code, v.why);
  return json({ status: 'pending', payment_id: paymentId, recheck_at: recheckAt });
}

/* ---------- 2) ตัวตั้งเวลา: ตรวจซ้ำสลิปที่รอบก่อนธนาคารหรือ SlipOK ตอบไม่ได้ ---------- */

type Due = { payment_id: number; payer_id: string; request_id: number; slip_path: string; amount: number; tries: number };

/** ผ่าน = จองสำเร็จ · ไม่ผ่าน = ไม่ปฏิเสธเอง ให้ทีมงานดูพร้อมเหตุผล (รอบแรกธนาคารยังไม่ยืนยันว่าสลิปปลอม ลูกค้าอาจโอนจริง) */
async function recheck(p: Due): Promise<string> {
  // ไม่ใส่ user_id: การตรวจซ้ำของระบบไม่กินโควตาส่งสลิปต่อวันของผู้จอง
  const slot = await openSlot(null, p.request_id, `กำลังตรวจซ้ำครั้งที่ ${p.tries}`);
  if (!slot) return 'error'; // รอบหน้าหยิบใหม่เอง (ดู slip_recheck_claim)
  const c: Ctx = { user: p.payer_id, requestId: p.request_id, fee: p.amount, slot };
  const file = await admin.storage.from('slips').download(p.slip_path);
  const v: Final = file.error || !file.data ? { act: 'retry', code: null, minutes: 3, why: 'อ่านไฟล์สลิปไม่ได้' } : await ask(c, file.data, p.slip_path);

  if (v.act === 'approve') {
    const { data, error } = await record(c, p.slip_path, true, v.transRef, v.amount, v.check);
    if (!error) {
      await log(c, 'approved', null, v.transRef);
      return String((data as { status: string }).status);
    }
    await log(c, 'error', null, error.message);
    await setRecheck(p.payment_id, { note: `SlipOK ตรวจผ่านแล้ว แต่ระบบบันทึกไม่ได้: ${dbMsg(error)}`, transRef: v.transRef }, null);
    return 'error';
  }
  if (v.act === 'retry') {
    await log(c, 'pending', v.code, v.why);
    await setRecheck(p.payment_id, { note: v.why }, v.minutes);
    return 'retry';
  }
  const note = v.act === 'reject' ? `ตรวจซ้ำแล้วไม่ผ่าน: ${v.why}` : v.why;
  await log(c, 'pending', v.code, note);
  await setRecheck(p.payment_id, { note, ...(v.act === 'manual' && v.transRef ? { transRef: v.transRef } : {}) }, null);
  return 'manual';
}

async function recheckDue(): Promise<Response> {
  const { data, error } = await admin.rpc('slip_recheck_claim', { p_limit: 10 });
  if (error) throw new Error('slip_recheck_claim');
  const results = await Promise.all(((data ?? []) as Due[]).map((p) => recheck(p).catch((e) => {
    console.error('slip: recheck failed', errName(e));
    return 'error';
  })));
  return json({ checked: results.length, results });
}

/* ---------- 3) แอดมิน: ตรวจการเชื่อมต่อ SlipOK ---------- */

async function status(req: Request): Promise<Response> {
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false },
  });
  // is_admin() ในฐานข้อมูลตรวจทั้ง role = admin, ไม่ถูกระงับ และ JWT เป็น aal2 (ยืนยัน 2 ชั้น)
  const { data: isAdmin } = await asUser.rpc('is_admin');
  if (isAdmin !== true) return json({ error: 'เฉพาะแอดมินที่ยืนยัน 2 ชั้นแล้ว' }, 403);
  const shared = { promptpay: own().promptpay, account: !!own().account }; // ไม่ส่งรหัส SlipOK หรือเลขบัญชีออกไป
  const none = missing();
  if (none.length) return json({ ...shared, state: 'missing', missing: none });
  try {
    const { http, out } = await slipok('/quota', 10_000);
    return json({ ...shared, ...quotaStatus(http, out) });
  } catch (e) {
    return json({ ...shared, state: 'down', why: `เชื่อมต่อ SlipOK ไม่ได้ (${errName(e)})` });
  }
}

/* ---------- ทางเข้า ---------- */

async function caller(req: Request) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const { data } = await admin.auth.getUser(auth.slice(7));
  return data?.user?.id ?? null;
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok');
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  // ตัวตั้งเวลาไม่มีผู้ใช้ ยืนยันด้วยรหัสสุ่มที่เก็บใน Vault ของฐานข้อมูล (ชุดเดียวกับงาน PDPA)
  const key = req.headers.get('x-cron-key');
  if (key !== null) {
    const { data: ok } = await admin.rpc('pdpa_cron_key_ok', { p_key: key });
    return ok === true ? await recheckDue() : json({ error: 'forbidden' }, 403);
  }

  const user = await caller(req);
  if (!user) return json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, 401);
  const raw = await req.json().catch(() => null);
  const body = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  return body.action === 'status' ? await status(req) : await submit(user, body);
}

Deno.serve(async (req) => {
  let res: Response;
  try {
    res = await handle(req);
  } catch (e) {
    // ไม่ส่งรายละเอียดภายใน (stack, ข้อความจากไลบรารี) ให้ผู้ใช้ · เก็บแค่ชนิด error ใน log ของฟังก์ชัน
    console.error('slip: unhandled', errName(e));
    res = json({ error: 'ระบบตรวจสลิปขัดข้องชั่วคราว ลองใหม่ในอีกสักครู่' }, 500);
  }
  for (const [k, v] of Object.entries(corsFor(req.headers.get('Origin'), ORIGINS))) res.headers.set(k, v);
  return res;
});
