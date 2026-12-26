// ตีความคำตอบของ SlipOK (API Guide v1.13) ให้เหลือแค่ "ระบบต้องทำอะไรต่อ"
// ห้าม import npm: หรือใช้ Deno.* ในไฟล์นี้ เพื่อให้ vitest ฝั่ง Node ทดสอบได้ (tests/slipok.test.ts)

/** บัญชีรับเงินของเว็บที่ใช้เทียบกับผู้รับในสลิป · account = เลขบัญชีธนาคารที่ผูกพร้อมเพย์ไว้ (ไม่บังคับ) */
export type Receiver = { promptpay: string; account?: string };
type Match = 'match' | 'mismatch' | 'unknown';

/** ตัวเลขที่เห็นในสลิป (ปิดบางหลักเป็น x) ตรงกับเลขของเว็บไหม เทียบจากท้าย
 *  'match' = หลักที่เห็นตรงทั้งหมดและเห็นอย่างน้อย 4 หลัก · 'mismatch' = มีหลักที่ไม่ตรง · 'unknown' = ข้อมูลไม่พอ */
export function maskedMatch(masked: unknown, id: string): Match {
  // เบอร์แบบสากล (66… / 0066…) เป็นเบอร์เดียวกับที่ขึ้นต้นด้วย 0
  const m = String(masked ?? '').toLowerCase().replace(/[^0-9x]/g, '').replace(/^(?:00)?66(?=[0-9x]{9}$)/, '0');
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

/** ผู้รับในสลิปเป็นบัญชีของเว็บไหม (ไม่พึ่งการตั้งค่าในหน้า SlipOK อย่างเดียว)
 *  ชี้ขาดด้วยเลขพร้อมเพย์ (proxy) · เลขบัญชีธนาคารใช้ได้แค่ยืนยันว่าตรง ไม่ใช้ปฏิเสธ (อาจผูกไว้หลายบัญชี) */
export function receiverCheck(receiver: any, own: Receiver): Match {
  const proxy = maskedMatch(receiver?.proxy?.value, own.promptpay);
  if (proxy !== 'unknown') return proxy;
  const account = [own.promptpay, own.account ?? ''].some((id) => maskedMatch(receiver?.account?.value, id) === 'match');
  return account ? 'match' : 'unknown';
}

/** การจองที่กำลังตรวจ: fee = ค่าจองจากฐานข้อมูล (ไม่รับจากหน้าเว็บ) · ref = รหัสที่ผู้จองใช้แจ้งทีมงาน */
export type Order = { fee: number; ref: string };

/** สิ่งที่ระบบต้องทำต่อหลังได้คำตอบจาก SlipOK · error = ข้อความให้ผู้จอง · why = เหตุผลให้ทีมงาน */
export type Verdict =
  | { act: 'approve'; transRef: string; amount: number; check: Record<string, unknown> } // ผ่านครบ ยืนยันการจองได้
  | { act: 'reject'; code: number; error: string; why: string }                          // ไม่ผ่านแน่นอน ให้ผู้จองแก้
  | { act: 'seen'; transRef: string }                                                    // เคยตรวจสลิปนี้แล้ว (1012) ต้องดูฐานข้อมูลว่าเคยใช้จองไหม
  | { act: 'manual'; code: number | null; why: string; transRef: string }                // ระบบตัดสินเองไม่ได้ ให้ทีมงานตรวจ
  | { act: 'retry'; code: number | null; why: string; minutes: number };                 // ขัดข้องชั่วคราว ตรวจซ้ำเองได้
/** ผลหลังดูฐานข้อมูลแล้ว (ไม่เหลือ 'seen') */
export type Final = Exclude<Verdict, { act: 'seen' }>;

/** ข้อความตอนสลิปไม่ผ่าน · คนที่โอนจริงต้องไม่ถูกบอกให้โอนซ้ำ */
const help = (ref: string) => `แจ้งทีมงานที่หน้าขอความช่วยเหลือ รหัส ${ref}`;
const REJECT: Record<number, (ref: string) => string> = {
  1005: () => 'รูปสลิปไม่ถูกต้อง ลองแนบรูปสลิปที่ชัดขึ้น',
  1006: () => 'รูปสลิปไม่ถูกต้อง ลองแนบรูปสลิปที่ชัดขึ้น',
  1007: () => 'ไม่พบ QR Code ในรูป กรุณาแนบสลิปโอนเงินตัวจริงจากแอปธนาคาร (ไม่ตัด QR ออก)',
  1008: () => 'QR ในรูปไม่ใช่สลิปโอนเงิน กรุณาแนบสลิปโอนเงินตัวจริงจากแอปธนาคาร',
  1011: (ref) => `ไม่พบรายการโอนนี้ในระบบธนาคาร หรือสลิปเก่าเกินไป · ถ้าโอนเงินไปแล้วจริง อย่าโอนซ้ำ ${help(ref)}`,
  1012: (ref) => `สลิปนี้เคยใช้ไปแล้ว · ถ้ายังไม่เคยใช้จอง ${help(ref)}`,
  1014: (ref) => `บัญชีผู้รับในสลิปไม่ใช่บัญชีของ HorSure · ถ้าโอนผ่าน QR ในหน้าชำระเงินไปแล้ว อย่าโอนซ้ำ ${help(ref)}`,
};
export const reject = (code: number, ref: string, why = ''): Final => {
  const error = REJECT[code](ref);
  return { act: 'reject', code, error, why: why || error };
};
const wrongAmount = (amount: unknown, { fee, ref }: Order): Verdict => ({
  act: 'reject', code: 1013, why: `ยอดในสลิป ${amount ?? 'ไม่ทราบ'} บาท ไม่ตรงกับค่าจอง ${fee} บาท`,
  error: `ยอดเงินในสลิป${amount == null ? '' : ` (${amount} บาท)`} ไม่ตรงกับค่าจอง ${fee} บาท · ถ้าโอนผิดยอดไปแล้ว อย่าเพิ่งโอนซ้ำ ${help(ref)}`,
});
const wrongReceiver = (r: any, ref: string): Verdict => reject(1014, ref,
  `ผู้รับในสลิปไม่ใช่บัญชีของเว็บ: ${[r?.displayName || r?.name, r?.proxy?.value || r?.account?.value].filter(Boolean).join(' ') || 'ไม่มีข้อมูล'}`);

/** ปัญหาที่ต้องแก้ที่การตั้งค่าหรือแพ็กเกจ SlipOK (ไม่ใช่ความผิดของสลิป) → ทีมงานตรวจเองไปก่อน */
const SETUP: Record<number, string> = {
  1001: 'SlipOK ไม่พบสาขานี้ · ตรวจค่า SLIPOK_BRANCH_ID',
  1002: 'รหัส API ของ SlipOK ไม่ถูกต้อง · ตรวจค่า SLIPOK_API_KEY',
  1003: 'แพ็กเกจ SlipOK หมดอายุ · ต่อแพ็กเกจใน LINE ของ SlipOK',
  1004: 'ใช้โควตา SlipOK เกินเพดานแล้ว · ต่อแพ็กเกจใน LINE ของ SlipOK',
  1015: 'SlipOK ไม่พบแพ็กเกจของร้าน · เลือกแพ็กเกจใน LINE ของ SlipOK',
};
const said = (out: any) => String(out?.message ?? '').slice(0, 200);
const raw = (http: number, out: any) => `SlipOK ตอบ ${[http, out?.code, said(out)].filter(Boolean).join(' ')}`;
/** SlipOK ล่มหรือตอบไม่ครบ (อ่านคำตอบไม่ได้) = ขัดข้องชั่วคราว ลองใหม่ได้ */
const isDown = (http: number, out: any) => http >= 500 || http === 429 || out == null;

/** อ่านคำตอบจาก POST /api/line/apikey/<branch> (ส่ง log=true และ amount ไปด้วย) · out = null ถ้าคำตอบไม่ใช่ JSON */
export function judge(http: number, out: any, order: Order, own: Receiver): Verdict {
  const d = out?.data;
  const transRef = String(d?.transRef ?? '').trim();
  if (http >= 200 && http < 300 && out?.success && d?.success) {
    // เทียบยอดจริง ไม่ปัดเศษ (99.50 ต้องไม่ผ่านค่าจอง 100)
    const amount = Number(d.amount);
    if (!Number.isFinite(amount) || amount !== order.fee) return wrongAmount(d.amount, order);
    const recv = receiverCheck(d.receiver, own);
    if (recv === 'mismatch') return wrongReceiver(d.receiver, order.ref);
    if (recv === 'unknown') return { act: 'manual', code: null, transRef, why: 'ยืนยันบัญชีผู้รับไม่ได้ (สลิปไม่แสดงเลขพร้อมเพย์) · ถ้าเจอบ่อย เพิ่มเลขบัญชีธนาคารที่ผูกพร้อมเพย์นี้ในค่า RECEIVER_ACCOUNT' };
    if (!transRef) return { act: 'manual', code: null, transRef, why: 'สลิปไม่มีเลขอ้างอิงธุรกรรม ระบบกันสลิปซ้ำไม่ได้' };
    return { act: 'approve', transRef, amount, check: {
      transRef, amount: d.amount, transDate: d.transDate, transTime: d.transTime,
      sendingBank: d.sendingBank, receivingBank: d.receivingBank,
      sender: d.sender?.displayName || d.sender?.name || null, receiver: d.receiver?.displayName || d.receiver?.name || null,
    } };
  }

  const code = Number(out?.code) || null;
  if (code === 1012) {
    // เคยตรวจแล้ว แต่ยอดหรือผู้รับไม่ตรง = สลิปที่ไม่ผ่านอยู่แล้ว บอกเหตุผลจริงแทน "เคยใช้ไปแล้ว"
    if (d?.amount != null && Number(d.amount) !== order.fee) return wrongAmount(d.amount, order);
    if (receiverCheck(d?.receiver, own) === 'mismatch') return wrongReceiver(d.receiver, order.ref);
    return { act: 'seen', transRef };
  }
  if (code === 1013) return wrongAmount(d?.amount, order);
  if (code === 1014) {
    // SlipOK เทียบกับบัญชีที่ผูกไว้ในหน้า SlipOK · เลขในสลิปเป็นของเว็บจริง = ผูกบัญชีใน SlipOK ผิด ห้ามปฏิเสธลูกค้า
    return receiverCheck(d?.receiver, own) === 'match'
      ? { act: 'manual', code, transRef, why: 'เงินเข้าพร้อมเพย์ของเว็บถูกต้อง แต่ SlipOK บอกว่าไม่ตรงกับบัญชีที่ผูกไว้ · แก้บัญชีรับเงินในหน้า SlipOK ให้เป็นเลขเดียวกับหน้าชำระเงิน' }
      : wrongReceiver(d?.receiver, order.ref);
  }
  // คู่มือยกตัวอย่าง 1007 ที่ข้อความเป็น "QR Code หมดอายุ หรือ ไม่มีรายการอยู่จริง" ด้วย (ความหมายเดียวกับ 1011)
  if (code === 1007 && /หมดอายุ|ไม่มีรายการ/.test(said(out))) return reject(1011, order.ref, said(out));
  if (code && REJECT[code]) return reject(code, order.ref, said(out));
  if (code === 1010) {
    const m = Math.ceil(Number(d?.delay) || Number(/(\d+)\s*นาที/.exec(said(out))?.[1]) || 10);
    return { act: 'retry', code, minutes: Math.min(Math.max(m, 1), 60), why: `ธนาคาร${d?.bankName ?? ''}ส่งข้อมูลช้า` };
  }
  if (code === 1009) return { act: 'retry', code, minutes: 15, why: 'ข้อมูลธนาคารขัดข้องชั่วคราว' };
  if (code && SETUP[code]) return { act: 'manual', code, transRef, why: SETUP[code] };
  if (isDown(http, out)) return { act: 'retry', code, minutes: 3, why: `SlipOK ขัดข้องชั่วคราว (${http})` };
  return { act: 'manual', code, transRef, why: raw(http, out) };
}

/** ผลตรวจการเชื่อมต่อ (GET …/quota ไม่กินโควตา) ให้หน้าแอดมิน */
export type SlipOkStatus =
  | { state: 'ok'; quota: number; special: number; over: number; endDate: string | null }
  | { state: 'setup'; code: number | null; why: string }
  | { state: 'down'; why: string };

export function quotaStatus(http: number, out: any): SlipOkStatus {
  const d = out?.data;
  if (http >= 200 && http < 300 && out?.success && d) {
    return { state: 'ok', quota: Number(d.quota) || 0, special: Number(d.specialQuota) || 0, over: Number(d.overQuota) || 0, endDate: d.endDate ? String(d.endDate).slice(0, 10) : null };
  }
  const code = Number(out?.code) || null;
  if (code && SETUP[code]) return { state: 'setup', code, why: SETUP[code] };
  if (isDown(http, out)) return { state: 'down', why: `SlipOK ขัดข้องชั่วคราว (${http})` };
  return { state: 'setup', code, why: raw(http, out) };
}
