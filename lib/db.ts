/* รูปแบบข้อมูลจากฐานข้อมูล (เฉพาะที่หน้าเว็บใช้) + ตัวช่วยแสดงผล */
import { bookingBase as baseOf, bookingFee as feeOf } from './fees';

export type Settings = {
  /** ค่าจองห้อง (สัดส่วน เช่น 0.03 = 3%) */
  booking_rate: number;
  /** เวลาที่ผู้จองมีให้ชำระค่าจอง (นาที) */
  booking_pay_min: number;
  /** ติดจองกี่ชั่วโมงแล้วเปลี่ยนเป็นเต็มเอง (ถ้าไม่มีเรื่องขอคืนเงิน) */
  reserve_hold_h: number;
  open_hour: number; close_hour: number; max_active_requests: number; rerequest_cooldown_h: number;
};

/** สถานะห้อง: ว่าง · ติดจอง (มีผู้ชำระค่าจองแล้ว หรือเจ้าของตั้งเอง) · เต็ม */
export type RoomStatus = 'available' | 'reserved' | 'rented';
export const ROOM_STATUS: Record<RoomStatus, string> = { available: 'ว่าง', reserved: 'ติดจอง', rented: 'เต็ม' };

export type Room = {
  id: number; post_id: number; room_no: string; floor: number; is_air: boolean;
  month_price: number; term_price: number | null; deposit: number; extra_cost: number;
  ask_price: number | null; status: RoomStatus;
  /** จำนวนห้องนอน (เฉพาะบ้านเช่า 1–20) หอ/ขายต่อเป็น null */
  bedrooms: number | null;
};

export type Post = {
  id: number; owner_id: string; kind: 'rent' | 'house' | 'resale'; area: 'city' | 'mu'; zone: string;
  dorm_name: string; poster_name: string; map_url: string | null; distance_text: string | null;
  water_rate: number; elec_rate: number; perk: string | null; contract_end: string | null;
  has_document: boolean; resale_paid: boolean; status: 'active' | 'hidden' | 'closed'; created_at: string;
  description: string | null; amenities: string[]; amenities_no: string[]; gender: 'mixed' | 'female' | 'male';
  admin_hidden: boolean; admin_reason: string | null;
  rooms: Room[]; post_photos: { path: string; sort: number }[]; reviews?: { stars: number }[];
};

/**
 * คำขอ = การจองห้อง
 * stpay = จองแล้ว รอชำระค่าจอง (ห้องล็อก) · open = ชำระค่าจองแล้ว ห้องติดจอง เห็นข้อมูลติดต่อกันและกัน
 * wait = สถานะแบบเก่า (รอเจ้าของหอจ่าย) ไม่มีการสร้างใหม่แล้ว
 * student_fee = ค่าจองที่ล็อกไว้ตอนกดจอง
 */
export type RequestRow = {
  id: number; room_id: number; student_id: string; nickname: string; move_month: string | null; budget: string | null;
  status: 'wait' | 'stpay' | 'open' | 'expired' | 'cancelled';
  owner_deadline: string | null; student_deadline: string | null; expire_reason: string | null;
  cancel_reason: string | null; discount_code: string | null; created_at: string;
  owner_fee: number | null; student_fee: number | null;
};

/** รายงานรีวิว (ตาราง review_reports) · ผู้ใช้เห็นเฉพาะของตัวเอง แอดมินเห็นทั้งหมด */
export type ReviewReport = {
  id: number; review_id: number; reporter_id: string | null;
  reason: 'spam' | 'contact_in_review' | 'abusive' | 'fake' | 'privacy' | 'other';
  detail: string | null; status: 'open' | 'actioned' | 'dismissed';
  admin_note: string | null; reviewed_by: string | null; reviewed_at: string | null; created_at: string;
};

/** คำต้องห้าม (ตาราง blocked_terms) · เฉพาะแอดมิน · ระบบแปลงเป็นตัวพิมพ์เล็กและตัดเว้นวรรคเกินให้เอง */
export type BlockedTerm = { id: number; term: string; kind: 'gambling' | 'spam' | 'other'; active: boolean; created_at: string };

export const POST_SELECT =
  'id,owner_id,kind,area,zone,dorm_name,poster_name,map_url,distance_text,water_rate,elec_rate,perk,contract_end,has_document,resale_paid,status,created_at,description,amenities,amenities_no,gender,admin_hidden,admin_reason,' +
  'rooms(id,post_id,room_no,floor,is_air,month_price,term_price,deposit,extra_cost,ask_price,status,bedrooms),post_photos(path,sort),reviews(stars)';

export const baht = (n: number | null | undefined) => Number(n || 0).toLocaleString('th-TH');
export const fmtTime = (t: string | number) =>
  new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' น.';

export const photoUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/room-photos/${path}`;

/** ราคาที่ใช้แสดง/กรอง: ขายต่อสัญญาใช้ราคาขายต่อ ห้องเช่าใช้ค่าห้องต่อเดือน */
export const roomPrice = (p: Pick<Post, 'kind'>, r: Room) => (p.kind === 'resale' ? r.ask_price ?? r.month_price : r.month_price);
type FeeRoom = Pick<Room, 'month_price' | 'deposit' | 'ask_price'>;
/**
 * ฐานค่าจอง (แยกจากราคาที่แสดง): หอ/บ้านเช่า = เงินประกัน (ไม่มีประกันใช้ค่าห้อง/เดือน) · ขายต่อ = ราคาขายต่อสัญญา
 * สูตรอยู่ที่ lib/fees.ts ที่เดียว (ต้องตรงกับ booking_base_price ในฐานข้อมูล)
 */
export const bookingBase = (p: Pick<Post, 'kind'>, r: FeeRoom) =>
  baseOf({ kind: p.kind, month: r.month_price, deposit: r.deposit, ask: r.ask_price });
/** ค่าจองห้อง (ต้องตรงกับ create_request ในฐานข้อมูล): booking_rate ของฐานค่าจอง ปัดเป็นบาท ขั้นต่ำ 1 บาท */
export const bookingFee = (s: Settings, p: Pick<Post, 'kind'>, r: FeeRoom) =>
  feeOf({ kind: p.kind, month: r.month_price, deposit: r.deposit, ask: r.ask_price }, s.booking_rate);
/** ช่วงจำนวนห้องนอนของบ้านหลายหลัง (ข้ามหลังที่ยังไม่ระบุ) · ไม่มีข้อมูลคืน null */
export const bedRange = (rooms: Pick<Room, 'bedrooms'>[]) => {
  const b = rooms.map((r) => r.bedrooms).filter((n): n is number => typeof n === 'number' && n > 0);
  return b.length ? { lo: Math.min(...b), hi: Math.max(...b) } : null;
};
export const pct = (rate: number) => +(rate * 100).toFixed(2);

/** แปลง error จากฐานข้อมูลเป็นข้อความที่อ่านได้ */
export const errText = (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง');
