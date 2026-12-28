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
export const KIND_L = { all: ['ทั้งหมด', 'All'], rent: ['หอให้เช่า', 'Dorm for rent'], house: ['บ้านเช่า', 'House for rent'], resale: ['ขายต่อสัญญา', 'Lease resale'] } as const;
export const GENDER_L = { mixed: ['หอรวม', 'Mixed'], female: ['หอหญิงล้วน', 'Women only'], male: ['หอชายล้วน', 'Men only'] } as const;
export const ROOM_L = { available: ['ว่าง', 'Available'], reserved: ['ติดจอง', 'Reserved'], rented: ['เต็ม', 'Taken'] } as const;
export const pick = (lang: Lang, v: readonly [string, string]) => (lang === 'en' ? v[1] : v[0]);

/** สิ่งอำนวยความสะดวก: ชื่อที่แอดมินตั้งเป็นภาษาไทย · มีคำแปลเฉพาะรายการเริ่มต้น */
/** แปลตามชื่อไทยที่แสดงจริง (ไม่ใช่รหัส) เพราะแอดมินเปลี่ยนชื่อรายการได้ · ไม่มีในรายการ = แสดงชื่อไทย */
const AMEN_EN: Record<string, string> = {
  'Wi-Fi': 'Wi-Fi', 'ที่จอดรถยนต์': 'Car parking', 'ที่จอดมอเตอร์ไซค์': 'Motorbike parking',
  'เครื่องซักผ้า': 'Washing machine', 'เครื่องซักผ้าหยอดเหรียญ': 'Coin laundry', 'กล้องวงจรปิด': 'CCTV',
  'คีย์การ์ด': 'Key card', 'เครื่องทำน้ำอุ่น': 'Water heater', 'เฟอร์นิเจอร์': 'Furniture', 'เฟอร์นิเจอร์ครบ': 'Fully furnished',
  'แอร์': 'Air conditioning', 'ตู้เย็น': 'Fridge', 'เลี้ยงสัตว์ได้': 'Pets allowed', 'ไม่มีเวลาปิดหอ': 'No curfew',
  'เข้าออกได้ 24 ชม.': '24-hour access', 'เตียง': 'Bed', 'รปภ.': 'Security guard', 'รปภ': 'Security guard', 'ลิฟต์': 'Elevator',
  'ซิงค์ล้างจาน': 'Kitchen sink', 'ตู้เสื้อผ้า': 'Wardrobe', 'ระเบียง': 'Balcony', 'TV': 'TV', 'ทีวี': 'TV',
  'โต๊ะเครื่องแป้ง': 'Dressing table', 'เก้าอี้': 'Chair', 'ช่องสายแลน': 'LAN port', 'โต๊ะ': 'Desk', 'ไมโครเวฟ': 'Microwave',
};
export const amenEn = (lang: Lang, _key: string, th: string) => (lang === 'en' ? AMEN_EN[th.trim()] ?? th : th);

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
  contact_in_post: 'Phone / LINE hidden in post or photo', unavailable: 'Room no longer available but still listed',
  spam: 'Spam / gambling or outside-site ads', other: 'Other',
} as const;
export const REVIEW_REPORT_EN = {
  spam: 'Spam / gambling or outside-site ads', contact_in_review: 'Phone / LINE hidden in review', abusive: 'Abusive / insulting / defamatory',
  fake: 'Fake review / never stayed here', privacy: "Reveals someone's personal info", other: 'Other',
} as const;
export const RSTATUS_EN = { open: 'Pending review', actioned: 'Hidden', dismissed: 'Dismissed' } as const;
export const DISPUTE_EN = {
  refund: 'Refund request', no_contact: 'Paid but cannot reach the other party', scam: 'Scammed / dishonest party', wrong_info: 'Room does not match listing', other: 'Other',
} as const;
export const REFUND_BANK_EN: Record<string, string> = {
  promptpay: 'PromptPay',
  kbank: 'Kasikornbank (KBank)',
  scb: 'Siam Commercial Bank (SCB)',
  ktb: 'Krungthai Bank',
  bbl: 'Bangkok Bank',
  gsb: 'Government Savings Bank',
  bay: 'Krungsri (BAY)',
  ttb: 'ttb',
  baac: 'BAAC',
  ghb: 'GH Bank',
  uob: 'UOB',
  cimb: 'CIMB Thai',
  kkp: 'Kiatnakin Phatra',
  tisco: 'TISCO',
  lhb: 'LH Bank',
  ibank: 'Islamic Bank of Thailand',
  tcrb: 'Thai Credit Bank',
};
export const REFUND_REASON_EN = {
  room_taken: 'Room already taken / owner says it is not available', no_contact_owner: 'Cannot reach the owner',
  not_as_listed: 'Room does not match the photos or listing', price_mismatch: 'Actual price differs from the listing',
  fee_not_deducted: 'Owner will not deduct the booking fee from the rent', found_other: 'Found a better place',
  plan_changed: 'Plans changed, no longer moving', wrong_room: 'Booked the wrong room or booked twice',
  pay_mistake: 'Transferred the wrong amount or paid twice', suspect_scam: 'Suspect the listing is a scam', other: 'Other',
} as const;
export const DSTATUS_EN = { open: 'Waiting for our team', investigating: 'Our team is investigating', refunded: 'Refunded', closed: 'Closed' } as const;
export const PAYKIND_EN = { booking_fee: 'Booking fee', owner_cycle: 'Owner fee (old)', resale_fee: 'Resale fee (old)', student_fee: 'Student fee (old)' } as const;
