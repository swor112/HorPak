/** ป้ายข้อความของรายงานประกาศและข้อพิพาท (ต้องตรงกับ check ในฐานข้อมูล) */
export const REPORT_REASONS = {
  fake: 'ประกาศปลอม / ไม่มีห้องนี้จริง',
  scam: 'หลอกให้โอนเงิน',
  wrong_info: 'ข้อมูลหรือราคาไม่ตรงความจริง',
  contact_in_post: 'แอบใส่เบอร์ / LINE ในประกาศหรือรูป',
  unavailable: 'ห้องไม่ว่างแล้วแต่ยังลงประกาศ',
  other: 'อื่นๆ',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export const DISPUTE_KINDS = {
  refund: 'ขอเงินคืน',
  no_contact: 'จ่ายแล้วติดต่ออีกฝ่ายไม่ได้',
  scam: 'ถูกหลอก / อีกฝ่ายไม่สุจริต',
  wrong_info: 'ห้องไม่ตรงกับประกาศ',
  other: 'อื่นๆ',
} as const;
export type DisputeKind = keyof typeof DISPUTE_KINDS;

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
} as const;
