/**
 * ยืนยันสถานะห้องทุก N วัน (app_settings.status_confirm_days ค่าเริ่มต้น 7)
 * ไม่กดภายใน N วัน → ประกาศถูกปิดเป็นส่วนตัว (ฐานข้อมูลซ่อนเองผ่าน RLS: confirm_cutoff())
 */
export const CONFIRM_DAYS_DEFAULT = 7;

const DAY = 86_400_000;

export type ConfirmState = {
  /** เวลาที่ประกาศจะถูกปิด ถ้าไม่กดยืนยัน */
  dueAt: Date;
  /** เหลือกี่วัน (ปัดขึ้น) · 0 = ถูกปิดแล้ว */
  daysLeft: number;
  /** ถูกปิดเป็นส่วนตัวแล้ว */
  expired: boolean;
  /** ใกล้ครบกำหนด (เหลือไม่เกิน 2 วัน · ตั้งรอบสั้นกว่า 4 วัน ใช้ครึ่งรอบ) */
  soon: boolean;
};

export const confirmState = (confirmedAt: string | null | undefined, days = CONFIRM_DAYS_DEFAULT, now = Date.now()): ConfirmState => {
  const base = confirmedAt ? new Date(confirmedAt).getTime() : now;
  const due = base + days * DAY;
  const left = due - now;
  const expired = left <= 0;
  const daysLeft = expired ? 0 : Math.ceil(left / DAY);
  return { dueAt: new Date(due), daysLeft, expired, soon: !expired && left <= Math.min(2, days / 2) * DAY };
};
