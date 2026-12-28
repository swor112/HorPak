/** ป้ายข้อความของรายงานประกาศและข้อพิพาท (ต้องตรงกับ check ในฐานข้อมูล) */
export const REPORT_REASONS = {
  fake: 'ประกาศปลอม / ไม่มีห้องนี้จริง',
  scam: 'หลอกให้โอนเงิน',
  wrong_info: 'ข้อมูลหรือราคาไม่ตรงความจริง',
  contact_in_post: 'แอบใส่เบอร์ / LINE ในประกาศหรือรูป',
  unavailable: 'ห้องไม่ว่างแล้วแต่ยังลงประกาศ',
  spam: 'สแปม / โฆษณาการพนันหรือเว็บภายนอก',
  other: 'อื่นๆ',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

/** ป้ายเหตุผลรายงานรีวิว (ต้องตรงกับ check ของ review_reports.reason และ report_review ในฐานข้อมูล) */
export const REVIEW_REPORT_REASONS = {
  spam: 'สแปม / โฆษณาการพนันหรือเว็บภายนอก',
  contact_in_review: 'แอบใส่เบอร์ / LINE ในรีวิว',
  abusive: 'คำหยาบ / ด่าทอ / ใส่ร้าย',
  fake: 'รีวิวปลอม / ไม่ได้พักจริง',
  privacy: 'เปิดเผยข้อมูลส่วนตัวของผู้อื่น',
  other: 'อื่นๆ',
} as const;
export type ReviewReportReason = keyof typeof REVIEW_REPORT_REASONS;

/** สถานะรายงาน (ใช้ทั้ง post_reports และ review_reports) */
export const REPORT_STATUS = {
  open: 'รอตรวจ',
  actioned: 'ซ่อนแล้ว',
  dismissed: 'ยกเลิกรายงาน',
} as const;

export const DISPUTE_KINDS = {
  refund: 'ขอเงินคืน',
  no_contact: 'จ่ายแล้วติดต่ออีกฝ่ายไม่ได้',
  scam: 'ถูกหลอก / อีกฝ่ายไม่สุจริต',
  wrong_info: 'ห้องไม่ตรงกับประกาศ',
  other: 'อื่นๆ',
} as const;
export type DisputeKind = keyof typeof DISPUTE_KINDS;

/** เหตุผลที่ขอเงินคืน (บังคับเลือกเมื่อเรื่องเป็น "ขอเงินคืน") · key ต้องตรงกับ disputes_refund_reason_check ใน 20261220000004 */
export const REFUND_REASONS = {
  room_taken: 'ห้องเต็มแล้ว หรือเจ้าของแจ้งว่าไม่ว่าง',
  no_contact_owner: 'ติดต่อเจ้าของไม่ได้',
  not_as_listed: 'ห้องไม่ตรงกับรูปหรือข้อมูลในประกาศ',
  price_mismatch: 'ราคาจริงไม่ตรงกับประกาศ',
  fee_not_deducted: 'เจ้าของไม่ยอมหักค่าจองออกจากค่าเช่า',
  found_other: 'เจอที่พักอื่นที่เหมาะกว่า',
  plan_changed: 'เปลี่ยนแผน ไม่ได้ย้ายแล้ว',
  wrong_room: 'จองผิดห้องหรือจองซ้ำ',
  pay_mistake: 'โอนเงินผิดยอดหรือโอนซ้ำ',
  suspect_scam: 'สงสัยว่าประกาศหลอกลวง',
  other: 'อื่นๆ',
} as const;
export type RefundReason = keyof typeof REFUND_REASONS;
export const isRefundReason = (v: unknown): v is RefundReason => typeof v === 'string' && Object.hasOwn(REFUND_REASONS, v);

/** ช่องทางรับเงินคืน (key ตรงกับ disputes_refund_bank_check ในฐานข้อมูล) */
export const REFUND_BANKS = {
  promptpay: 'พร้อมเพย์',
  kbank: 'กสิกรไทย',
  scb: 'ไทยพาณิชย์',
  ktb: 'กรุงไทย',
  bbl: 'กรุงเทพ',
  gsb: 'ออมสิน',
  bay: 'กรุงศรีอยุธยา',
  ttb: 'ทีทีบี (ttb)',
  baac: 'ธ.ก.ส.',
  ghb: 'ธอส.',
  uob: 'ยูโอบี',
  cimb: 'ซีไอเอ็มบี ไทย',
  kkp: 'เกียรตินาคินภัทร',
  tisco: 'ทิสโก้',
  lhb: 'แลนด์ แอนด์ เฮ้าส์',
  ibank: 'อิสลามแห่งประเทศไทย',
  tcrb: 'ไทยเครดิต',
} as const;
export type RefundBank = keyof typeof REFUND_BANKS;
export const isRefundBank = (v: unknown): v is RefundBank => typeof v === 'string' && Object.hasOwn(REFUND_BANKS, v);
/** เก็บเฉพาะตัวเลข (ผู้ใช้พิมพ์ขีดหรือเว้นวรรคมาได้) */
export const accountDigits = (v: string) => v.replace(/[\s-]/g, '');
/** ตรวจบัญชีรับเงินคืน (ฐานข้อมูลตรวจซ้ำใน open_dispute) · null = ผ่าน */
export function refundAccountError(bank: string, account: string, name: string): 'bank' | 'account' | 'name' | null {
  if (!isRefundBank(bank)) return 'bank';
  if (!(bank === 'promptpay' ? /^(0[0-9]{9}|[0-9]{13})$/ : /^[0-9]{10,15}$/).test(accountDigits(account))) return 'account';
  const n = name.trim();
  return n.length >= 2 && n.length <= 100 ? null : 'name';
}

/** ตรวจฟอร์มขอเงินคืน/แจ้งปัญหา ก่อนส่ง (ฐานข้อมูลตรวจซ้ำใน open_dispute) · คืน null = ผ่าน */
export function disputeFormError(kind: DisputeKind, reason: RefundReason | '', detail: string): 'reason' | 'other' | 'detail' | null {
  const body = detail.trim();
  if (kind === 'refund') {
    if (!reason) return 'reason';
    if (reason === 'other' && !body) return 'other';
    return null;
  }
  return body ? null : 'detail';
}

export const DISPUTE_STATUS = {
  open: 'รอทีมงานรับเรื่อง',
  investigating: 'ทีมงานกำลังตรวจสอบ',
  refunded: 'คืนเงินแล้ว',
  closed: 'ปิดเรื่องแล้ว',
} as const;

export const PAY_KIND = {
  booking_fee: 'ค่าจองห้อง',
  // ค่าบริการแบบเก่า (ยกเลิกแล้ว 30 พ.ย. 69) เก็บไว้แสดงประวัติ
  owner_cycle: 'ค่าบริการเจ้าของหอ (แบบเก่า)', resale_fee: 'ค่าบริการขายต่อสัญญา (แบบเก่า)', student_fee: 'ค่าบริการนักศึกษา (แบบเก่า)',
} as const;

/** ระยะเวลาเก็บไฟล์ส่วนบุคคล (ต้องตรงกับ pdpa_due_files ในฐานข้อมูล) */
export const RETENTION = {
  verified: 'ผ่าน: เก็บตลอดที่บัญชียังใช้งาน ลบพร้อมบัญชี · ไม่ผ่าน: ลบอัตโนมัติ 90 วันหลังแจ้งผล',
  rejectedDays: 90,
  slip: '180 วันหลังตรวจ',
  orphan: 'อัปโหลดแล้วแต่ส่งไม่ถึงทีมงาน (เช่น เน็ตหลุด): ลบอัตโนมัติใน 7 วัน',
} as const;

/**
 * กำหนดเวลาขอคืนค่าจอง (ตรงกับ open_dispute ในฐานข้อมูล)
 * การจองที่ได้ห้อง (open = ติดจอง, done = สำเร็จ) ขอคืนได้ภายใน holdH ชม. หลังชำระ เลยกำหนด = ตกลงเช่า
 * การจองที่ถูกยกเลิก / ห้องไม่ว่างตอนเงินเข้า: ลูกค้าไม่ได้ห้อง ขอคืนได้ตามกรอบ 60 วัน → คืนค่า null
 */
export function refundDeadline(reqStatus: string | null | undefined, paidAt: string | null | undefined, holdH: number): number | null {
  if (!paidAt || (reqStatus !== 'open' && reqStatus !== 'done')) return null;
  return Date.parse(paidAt) + holdH * 3_600_000;
}
export const refundClosed = (reqStatus: string | null | undefined, paidAt: string | null | undefined, holdH: number, now = Date.now()) => {
  const d = refundDeadline(reqStatus, paidAt, holdH);
  return d !== null && now > d;
};

/** การจองที่สิ้นสุด (expired) แต่ผู้จองโอนเงินแล้ว: 'claim' = ยังไม่ได้เงินคืน ต้องกดขอคืน · 'refunded' = คืนครบแล้ว · null = ไม่เคยจ่าย
 *  เช่น โอนช้าแล้วห้องถูกคนอื่นจองไป (expire_reason ยังเป็น 'student') ห้ามบอกว่า "ไม่ได้ชำระ" */
export type PaidInfo = { amount: number; refunded_amount: number | null };
export const endedPaid = (reqStatus: string | null | undefined, pay: PaidInfo | null | undefined): 'claim' | 'refunded' | null =>
  reqStatus !== 'expired' || !pay ? null : (pay.refunded_amount ?? 0) >= pay.amount ? 'refunded' : 'claim';

/** แถวประวัติสถานะห้อง (room_status_log) */
export type RoomLog = {
  id: number; room_id: number | null; post_id: number | null; room_no: string | null; old_status: string; new_status: string;
  actor: 'owner' | 'admin' | 'system'; changed_by: string | null; note: string | null; request_id: number | null;
  booked_at: string | null; reserved_at: string | null; changed_at: string;
};
export const ROOM_ACTOR: Record<RoomLog['actor'], string> = { owner: 'เจ้าของโพสต์', admin: 'แอดมิน', system: 'ระบบ' };
/** อธิบายว่าเปลี่ยนเพราะอะไร (บันทึกจาก set_room_status หรือเดาจากเส้นทางของระบบ) */
export function roomLogReason(l: Pick<RoomLog, 'actor' | 'note' | 'old_status' | 'new_status'>): string {
  if (l.note) return l.note;
  if (l.new_status === 'reserved') return 'ผู้จองชำระค่าจองแล้ว';
  if (l.actor === 'system' && l.old_status === 'reserved' && l.new_status === 'rented') return 'ครบเวลาติดจอง (อัตโนมัติ)';
  if (l.old_status === 'reserved' && l.new_status === 'available') return 'คืนค่าจองแล้ว';
  return '-';
}
/** เปลี่ยนสถานะหลังห้องขึ้นติดจองกี่ชั่วโมง (ทศนิยม 1 ตำแหน่ง) */
export const hoursAfter = (from: string | null, to: string) => (from ? Math.round(((Date.parse(to) - Date.parse(from)) / 3_600_000) * 10) / 10 : null);
