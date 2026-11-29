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

export const PAY_KIND = { owner_cycle: 'ค่าบริการเจ้าของหอ', resale_fee: 'ค่าบริการขายต่อสัญญา', student_fee: 'ค่าบริการนักศึกษา' } as const;

/** ระยะเวลาเก็บไฟล์ส่วนบุคคล (ต้องตรงกับ pdpa_due_files ในฐานข้อมูล) */
export const RETENTION = {
  verified: 'ผู้ที่ยืนยันผ่าน: เก็บไว้จนกว่าแอดมินจะลบ (ใช้เป็นหลักฐานเมื่อมีการโกง)',
  rejected: 'ผู้ที่ไม่ผ่าน: รูปคู่บัตรลบทันที เอกสารแนบลบใน 30 วัน',
  slip: '180 วันหลังตรวจ',
} as const;
