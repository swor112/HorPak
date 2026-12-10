/**
 * สองภาษา (ไทย/อังกฤษ) · เลือกภาษาเก็บในคุกกี้ `lang` 1 ปี (ไม่ได้เลือก = ไทย)
 * ใช้: const t = tr(lang); t('ข้อความไทย', 'English text')
 * ข้อความที่ผู้ใช้พิมพ์เอง (ชื่อหอ รายละเอียด รีวิว) แสดงตามที่พิมพ์ ไม่แปล
 */
export type Lang = 'th' | 'en';
export type T = (th: string, en: string) => string;

export const isLang = (v: unknown): v is Lang => v === 'th' || v === 'en';
export const tr = (lang: Lang): T => (th, en) => (lang === 'en' ? en : th);

/** ชื่อเขต/โซน (ค่าในฐานข้อมูลเป็นภาษาไทย ใช้เป็น key) */
const PLACE_EN: Record<string, string> = {
  'เขตอำเภอเมือง': 'City district',
  'เขต ม.ใหม่': 'New MSU campus',
  'ราชภัฏ': 'Rajabhat',
  'เทคนิค': 'Technical College',
  'อาชีว': 'Vocational College',
  'ท่าขอนยาง': 'Tha Khon Yang',
  'ขามเรียง': 'Kham Riang',
  'หน้าป้าย': 'Na Pai',
  'อื่นๆ': 'Other',
  'มหาสารคาม': 'Maha Sarakham',
};
export const place = (lang: Lang, th: string) => (lang === 'en' ? PLACE_EN[th] ?? th : th);

/** ป้ายที่เป็นค่าคงที่ (ประเภทประกาศ เพศ สถานะห้อง) */
export const KIND_L = { all: ['ทั้งหมด', 'All'], rent: ['หอให้เช่า', 'Dorm for rent'], resale: ['ขายต่อสัญญา', 'Lease resale'] } as const;
export const GENDER_L = { mixed: ['หอรวม', 'Mixed'], female: ['หอหญิงล้วน', 'Women only'], male: ['หอชายล้วน', 'Men only'] } as const;
export const ROOM_L = { available: ['ว่าง', 'Available'], reserved: ['ติดจอง', 'Reserved'], rented: ['เต็ม', 'Taken'] } as const;
export const pick = (lang: Lang, v: readonly [string, string]) => (lang === 'en' ? v[1] : v[0]);

/** สิ่งอำนวยความสะดวก: ชื่อที่แอดมินตั้งเป็นภาษาไทย · มีคำแปลเฉพาะรายการเริ่มต้น */
const AMEN_EN: Record<string, string> = {
  wifi: 'Wi-Fi', car_park: 'Car parking', moto_park: 'Motorbike parking', laundry: 'Coin laundry', cctv: 'CCTV',
  keycard: 'Key card', water_heater: 'Water heater', furniture: 'Fully furnished', fridge: 'Fridge', pets: 'Pets allowed', no_curfew: 'No curfew',
};
export const amenEn = (lang: Lang, key: string, th: string) => (lang === 'en' ? AMEN_EN[key] ?? th : th);

/** เวลาแบบสั้น ตามภาษา (เวลาไทยเสมอ) */
export const fmtTimeL = (lang: Lang, t: string | number) =>
  lang === 'en'
    ? new Date(t).toLocaleString('en-GB', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' น.';
export const fmtDateL = (lang: Lang, t: string | number) =>
  new Date(t).toLocaleDateString(lang === 'en' ? 'en-GB' : 'th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' });

/** ค่าภาษาไทยที่เก็บในฐานข้อมูลเป็นตัวเลือกคงที่ (เหตุผลยกเลิก ฯลฯ) · ไม่มีในรายการ = แสดงตามเดิม */
const FIXED_EN: Record<string, string> = {
  'รอนานเกินไป': 'Waited too long', 'เจอห้องอื่นแล้ว': 'Found another room', 'เปลี่ยนใจ': 'Changed my mind', 'อื่นๆ': 'Other',
  'รูปไม่ชัด': 'Photo not clear', 'หน้าไม่ตรงกับรูปบนบัตร': 'Face does not match ID card', 'ไม่เห็นรหัสในรูป': 'Code not visible in photo',
  'ชื่อไม่ตรงกับบัตร': 'Name does not match ID card', 'บัตรหมดอายุ': 'ID card expired',
};
export const fixed = (lang: Lang, th: string | null | undefined) => (th == null ? '' : lang === 'en' ? FIXED_EN[th] ?? th : th);

/** ป้ายภาษาอังกฤษของตัวเลือกใน lib/moderation.ts (key เดียวกัน) */
export const REPORT_EN = {
  fake: 'Fake listing / room does not exist', scam: 'Asks for money transfer (scam)', wrong_info: 'Wrong info or price',
  contact_in_post: 'Phone / LINE hidden in post or photo', unavailable: 'Room no longer available but still listed', other: 'Other',
} as const;
export const DISPUTE_EN = {
  refund: 'Refund request', no_contact: 'Paid but cannot reach the other party', scam: 'Scammed / dishonest party', wrong_info: 'Room does not match listing', other: 'Other',
} as const;
export const DSTATUS_EN = { open: 'Waiting for our team', investigating: 'Our team is investigating', refunded: 'Refunded', closed: 'Closed' } as const;
export const PAYKIND_EN = { booking_fee: 'Booking fee', owner_cycle: 'Owner fee (old)', resale_fee: 'Resale fee (old)', student_fee: 'Student fee (old)' } as const;
