import type { SupabaseClient } from '@supabase/supabase-js';
import { must, type Post, type RequestRow } from './db';

/** การจองของฉัน 1 รายการ (ผลของฟังก์ชัน my_bookings ในฐานข้อมูล) */
export type MyBooking = Pick<RequestRow, 'id' | 'room_id' | 'created_at' | 'status' | 'expire_reason' | 'cancel_reason'
  | 'student_deadline' | 'student_fee' | 'discount_code' | 'move_month'> & {
  room_no: string; is_air: boolean; post_id: number; kind: Post['kind']; dorm_name: string; owner_id: string; poster_name: string;
  /** หน้าประกาศยังเปิดดูได้ไหม (false = ปิด ถูกซ่อน หรือเจ้าของไม่ได้ยืนยันสถานะห้อง) */
  post_visible: boolean;
};

/**
 * การจองทั้งหมดของผู้ใช้ที่ล็อกอิน ใหม่ก่อน
 * ห้ามอ่านชื่อหอผ่าน requests → rooms → posts ตรงๆ: ประกาศที่ปิดหรือถูกซ่อน ผู้จองอ่านไม่ได้ จะได้ค่าว่างแล้วหน้าล่ม
 */
export async function myBookings(sb: SupabaseClient, status: RequestRow['status'] | null = null): Promise<MyBooking[]> {
  return (must(await sb.rpc('my_bookings', { p_status: status })) as MyBooking[] | null) ?? [];
}

/**
 * คำค้นรหัสการจองของแอดมิน (เช่น "hs35-a1b2 " → "HS35A1B2")
 * เหลือแค่ A-Z 0-9 จึงใช้ต่อกับ ilike ได้โดยไม่มีอักขระพิเศษ (% _ ,) หลุดไป
 */
export const bookingCodeTerm = (raw: unknown): string => String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 30);

/** ใบชำระค่าจอง (ตาราง payments) เท่าที่หน้าของผู้จองใช้ */
export const SLIP_SELECT = 'id,request_id,status,amount,refunded_amount,created_at,reviewed_at,reject_reason,recheck_at';
export type SlipRow = {
  id: number; request_id: number | null; status: 'pending' | 'approved' | 'rejected'; amount: number; refunded_amount: number | null;
  created_at: string; reviewed_at: string | null; reject_reason: string | null; recheck_at: string | null;
};
/** สถานะสลิปของการจอง 1 รายการ */
export type SlipState = {
  /** รายการที่ชำระสำเร็จ (ใช้ขอคืนเงิน) */
  paid: SlipRow | null;
  /** ใบที่ส่งแล้วยังไม่รู้ผล · recheckAt = ระบบจะตรวจซ้ำเองเวลานี้ (ว่าง = รอทีมงาน) */
  pending: { sentAt: string; recheckAt: string | null } | null;
  /** เหตุผลที่สลิปใบล่าสุดไม่ผ่าน */
  rejected: string | null;
};

/** รวมใบชำระของผู้จองเป็นสถานะต่อการจอง · rows ต้องเรียงใหม่ก่อน */
export function slipStates(rows: SlipRow[] | null): Map<number, SlipState> {
  const out = new Map<number, SlipState>();
  for (const x of rows ?? []) {
    if (x.request_id == null) continue;
    let s = out.get(x.request_id);
    if (!s) out.set(x.request_id, s = { paid: null, pending: null, rejected: x.status === 'rejected' ? x.reject_reason || '-' : null });
    if (x.status === 'pending') s.pending = { sentAt: x.created_at, recheckAt: x.recheck_at };
    if (x.status === 'approved') s.paid ??= x;
  }
  return out;
}

const LATE_MS = 7 * 86_400_000;
/**
 * หมดเวลาล็อกห้องแล้ว แต่ผู้จองอาจโอนเงินไปก่อน → ยังให้แนบสลิปได้ 7 วัน (ห้องว่าง = จองให้ · ไม่ว่าง = ขอคืนเงิน)
 * ถ้าจองห้องเดิมใหม่แล้ว ให้แนบสลิปที่การจองใหม่แทน
 */
export const canSendLate = (r: MyBooking, slip: SlipState | undefined, all: MyBooking[], now = Date.now()) =>
  r.status === 'expired' && r.expire_reason === 'student' && !slip?.paid && !!r.student_deadline && now - Date.parse(r.student_deadline) < LATE_MS
  && !all.some((x) => x.id !== r.id && x.room_id === r.room_id && (x.status === 'stpay' || x.status === 'open'));
