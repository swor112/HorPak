/** ผู้ลงประกาศแจ้งขอค่าเสียเวลาได้ภายในกี่วันหลังครบเวลาติดจอง (ตรงกับเงื่อนไขการใช้งาน ข้อ 5) */
export const CLAIM_DAYS = 7;

/** ยังแสดงปุ่มแจ้งขอค่าเสียเวลาอยู่ไหม · เผื่ออีก 1 วันเพราะ created_at มาก่อนเวลาที่ชำระจริง */
export const claimOpen = (createdAt: string, holdH: number, now = Date.now()) =>
  now < +new Date(createdAt) + (holdH + (CLAIM_DAYS + 1) * 24) * 3_600_000;
