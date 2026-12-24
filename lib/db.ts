import { tr, type Lang } from './i18n';

/* รูปแบบข้อมูลจากฐานข้อมูล (เฉพาะที่หน้าเว็บใช้) + ตัวช่วยแสดงผล */

export type Settings = {
  /** ค่าจองห้อง (สัดส่วน เช่น 0.03 = 3%) */
  booking_rate: number;
  /** เวลาที่ผู้จองมีให้ชำระค่าจอง (นาที) */
  booking_pay_min: number;
  /** ติดจองกี่ชั่วโมงแล้วเปลี่ยนเป็นเต็มเอง (ถ้าไม่มีเรื่องขอคืนเงิน) */
  reserve_hold_h: number;
  open_hour: number; close_hour: number; max_active_requests: number; rerequest_cooldown_h: number;
  /** เจ้าของต้องกดยืนยันสถานะห้องทุกกี่วัน ไม่กด = ประกาศถูกปิดเป็นส่วนตัว (ค่าเริ่มต้น 7) */
  status_confirm_days?: number;
  /** แอดมินเปิดรับสมัครพาร์ทเนอร์บริการเสริมอยู่หรือไม่ */
  partner_signup_open?: boolean;
  /** บริการ / โซนที่ปิดรับสมัครพาร์ทเนอร์ (ว่าง = เปิดทั้งหมด) */
  partner_services_closed?: string[];
  partner_zones_closed?: string[];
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
  /** เวลาที่ห้องขึ้นติดจอง (นับเวลาติดจอง reserve_hold_h ชม.) */
  reserved_at?: string | null;
};

export type Post = {
  id: number; owner_id: string; kind: 'rent' | 'house' | 'resale'; area: 'city' | 'mu'; zone: string;
  dorm_name: string; poster_name: string; map_url: string | null; distance_text: string | null;
  water_rate: number; elec_rate: number; perk: string | null; contract_end: string | null;
  has_document: boolean; resale_paid: boolean; status: 'active' | 'hidden' | 'closed'; created_at: string;
  description: string | null; amenities: string[]; amenities_no: string[]; gender: 'mixed' | 'female' | 'male';
  admin_hidden: boolean; admin_reason: string | null;
  /** กดยืนยันสถานะห้องครั้งล่าสุด (ไม่กดภายใน status_confirm_days วัน = ปิดเป็นส่วนตัว) */
  status_confirmed_at?: string | null;
  rooms: Room[]; post_photos: { path: string; sort: number }[];
};

/**
 * คำขอ = การจองห้อง
 * stpay = จองแล้ว รอชำระค่าจอง (ห้องล็อก) · open = ชำระค่าจองแล้ว ห้องติดจอง เห็นข้อมูลติดต่อกันและกัน
 * wait = สถานะแบบเก่า (รอเจ้าของหอจ่าย) ไม่มีการสร้างใหม่แล้ว
 * student_fee = ค่าจองที่ล็อกไว้ตอนกดจอง
 */
export type RequestRow = {
  id: number; room_id: number; student_id: string; nickname: string; move_month: string | null; budget: string | null;
  status: 'wait' | 'stpay' | 'open' | 'done' | 'expired' | 'cancelled';
  owner_deadline: string | null; student_deadline: string | null; expire_reason: string | null;
  cancel_reason: string | null; discount_code: string | null; created_at: string;
  owner_fee: number | null; student_fee: number | null;
};

/** คำต้องห้าม (ตาราง blocked_terms) · เฉพาะแอดมิน · ระบบแปลงเป็นตัวพิมพ์เล็กและตัดเว้นวรรคเกินให้เอง */
export type BlockedTerm = { id: number; term: string; kind: 'gambling' | 'spam' | 'other'; active: boolean; created_at: string };

export const POST_SELECT =
  'id,owner_id,kind,area,zone,dorm_name,poster_name,map_url,distance_text,water_rate,elec_rate,perk,contract_end,has_document,resale_paid,status,created_at,description,amenities,amenities_no,gender,admin_hidden,admin_reason,status_confirmed_at,' +
  'rooms(id,post_id,room_no,floor,is_air,month_price,term_price,deposit,extra_cost,ask_price,status,bedrooms,reserved_at),post_photos(path,sort)';

/**
 * ผลอ่านจากฐานข้อมูลที่หน้าเว็บขาดไม่ได้: อ่านไม่สำเร็จให้ขึ้นหน้า "โหลดไม่สำเร็จ ลองใหม่"
 * (ถ้าปล่อยผ่าน หน้าจะบอกผิดว่า "ยังไม่มีข้อมูล" หรือ "ไม่พบหน้านี้")
 */
export const must = <T>({ data, error }: { data: T; error: { message?: string } | null }): T => {
  if (error) throw error instanceof Error ? error : new Error(error.message || 'database error', { cause: error });
  return data;
};
/** เลขรายการจากลิงก์ (/p/12) · ไม่ใช่เลขที่ใช้ได้ = null ไม่ต้องไปถามฐานข้อมูล */
export const rowId = (v: string | null | undefined): number | null => (v && /^[1-9]\d{0,14}$/.test(v) ? Number(v) : null);
/** รหัสผู้ใช้จากลิงก์ (/u/…, /admin?u=…) */
export const isUuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

export const baht = (n: number | null | undefined) => Number(n || 0).toLocaleString('th-TH');
export const fmtTime = (t: string | number) =>
  new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' น.';

export const photoUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/room-photos/${path}`;

/** ราคาที่ใช้แสดง/กรอง: ขายต่อสัญญาใช้ราคาขายต่อ ห้องเช่าใช้ค่าห้องต่อเดือน */
export const roomPrice = (p: Pick<Post, 'kind'>, r: Room) => (p.kind === 'resale' ? r.ask_price ?? r.month_price : r.month_price);
/**
 * ฐานค่าจอง (แยกจากราคาที่แสดง): หอ = เงินประกัน · บ้านเช่า = เงินประกัน · ขายต่อ = มูลค่าสัญญา
 * ต้องตรงกับ create_request ในฐานข้อมูล
 */
export const bookingBase = (p: Pick<Post, 'kind'>, r: Pick<Room, 'month_price' | 'deposit' | 'ask_price'>) =>
  p.kind === 'resale' ? r.ask_price ?? r.month_price : r.deposit || 0;
/** ค่าจองห้อง (ต้องตรงกับ create_request ในฐานข้อมูล): 3% ของฐานค่าจอง ขั้นต่ำ 1 บาท */
export const bookingFee = (s: Settings, p: Pick<Post, 'kind'>, r: Pick<Room, 'month_price' | 'deposit' | 'ask_price'>) =>
  Math.max(Math.round(bookingBase(p, r) * s.booking_rate), 1);
/** ช่วงจำนวนห้องนอนของบ้านหลายหลัง (ข้ามหลังที่ยังไม่ระบุ) · ไม่มีข้อมูลคืน null */
export const bedRange = (rooms: Pick<Room, 'bedrooms'>[]) => {
  const b = rooms.map((r) => r.bedrooms).filter((n): n is number => typeof n === 'number' && n > 0);
  return b.length ? { lo: Math.min(...b), hi: Math.max(...b) } : null;
};
export const pct = (rate: number) => +(rate * 100).toFixed(2);

const HAS_THAI = /[\u0e00-\u0e7f]/;
/** error ที่โค้ดเราตั้งข้อความให้ผู้ใช้อ่านเอง (ทั้งไทย/อังกฤษ) · errText แสดงข้อความนี้ตรงๆ */
export class UserError extends Error { override name = 'UserError'; }
/**
 * แปลง error เป็นข้อความที่ผู้ใช้อ่านได้ · แสดงตรงๆ เฉพาะข้อความที่เราตั้งใจเขียนให้ผู้ใช้อ่าน
 * (raise exception ภาษาไทยใน SQL = code P0001 · Error ภาษาไทยที่โค้ดเราโยนเอง/ edge function ตอบ)
 * error ระบบ (Postgres มีชื่อตาราง/constraint, Auth, Storage, เครือข่าย) → ข้อความกลางบอกวิธีแก้ ไม่โชว์ของดิบ
 */
export const errText = (e: unknown, lang: Lang = 'th'): string => {
  const t = tr(lang);
  const fallback = t('เกิดข้อผิดพลาด ลองใหม่อีกครั้ง ถ้ายังไม่ได้ ติดต่อทีมงานที่หน้า "ขอความช่วยเหลือ"', 'Something went wrong. Please try again, or contact us on the Help page.');
  if (e instanceof UserError) return e.message;
  if (!e || typeof e !== 'object' || !('message' in e)) return fallback;
  const x = e as { message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown };
  const msg = typeof x.message === 'string' ? x.message : '';
  const code = typeof x.code === 'string' ? x.code : x.code == null ? '' : String(x.code);
  if (code === 'P0001' && HAS_THAI.test(msg)) return msg;
  if (!code && HAS_THAI.test(msg)) return msg;
  const status = String(x.statusCode ?? x.status ?? '');
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) return t('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่', 'Could not connect. Check your internet and try again.');
  if (code === 'PGRST301' || /jwt expired|session.*(expired|missing)|refresh token/i.test(msg)) return t('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่', 'Your session has expired. Please log in again.');
  if (code === '42501' || status === '403') return t('คุณไม่มีสิทธิ์ทำรายการนี้ ลองโหลดหน้าใหม่หรือเข้าสู่ระบบใหม่', 'You do not have permission to do this. Try reloading or logging in again.');
  if (code === '23505' || status === '409') return t('มีข้อมูลนี้อยู่แล้ว โหลดหน้าใหม่เพื่อดูข้อมูลล่าสุด', 'This already exists. Reload the page to see the latest data.');
  if (code === '22001') return t('ข้อความยาวเกินกำหนด ลองย่อให้สั้นลง', 'The text is too long. Please shorten it.');
  if (code === '23514' || code === '22P02' || code === '23502') return t('ข้อมูลบางช่องไม่ถูกต้อง ตรวจแล้วลองใหม่', 'Some fields are invalid. Please check and try again.');
  if (status === '413' || /maximum allowed size|payload too large/i.test(msg)) return t('ไฟล์ใหญ่เกินกำหนด เลือกไฟล์ที่เล็กลง', 'The file is too large. Choose a smaller file.');
  if (status === '429' || /rate limit|too many requests/i.test(msg)) return t('ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่', 'Too many attempts. Please wait a moment and try again.');
  return fallback;
};
