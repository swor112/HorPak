import type { IconName } from '@/components/site/Icon';
import { AREAS } from './config';

/**
 * บริการเสริม (รองจากหอพัก/บ้านเช่า) · หมวดบริการอยู่ในตาราง service_categories แอดมินเพิ่ม/แก้เองได้
 * (ชื่อ คำอธิบาย ไอคอน รูป ราคาเริ่มต้น) · เว็บไม่เก็บค่าบริการหรือเปอร์เซ็นต์ ลูกค้าติดต่อพาร์ทเนอร์โดยตรง
 */
export type ServiceKey = string;
export interface ServiceCategory {
  key: ServiceKey; th: string; en: string; sub_th: string | null; sub_en: string | null;
  icon: string; photo_path: string | null; price_from: number | null; sort: number; active: boolean;
}
/** หมวดตั้งต้น (ตรงกับที่ migration ใส่ไว้) ใช้เมื่อโหลดจากฐานข้อมูลไม่ได้ */
export const DEFAULT_CATEGORIES: ServiceCategory[] = [
  { key: 'move', th: 'รับย้ายหอ', en: 'Moving', sub_th: 'ขนของย้ายหอ ย้ายบ้าน', sub_en: 'Move your stuff between dorms or houses', icon: 'truck', photo_path: null, price_from: null, sort: 10, active: true },
  { key: 'clean', th: 'ทำความสะอาดห้อง', en: 'Room cleaning', sub_th: 'ทำความสะอาดก่อนเข้าอยู่ หรือก่อนย้ายออก', sub_en: 'Clean before moving in or out', icon: 'sparkles', photo_path: null, price_from: null, sort: 20, active: true },
  { key: 'laundry', th: 'รับซักผ้า', en: 'Laundry', sub_th: 'ซัก อบ พับ รับส่งถึงที่พัก', sub_en: 'Wash, dry, fold, pickup & delivery', icon: 'shirt', photo_path: null, price_from: null, sort: 30, active: true },
  { key: 'moto_repair', th: 'ช่างซ่อมรถจักรยานยนต์นอกสถานที่', en: 'On-site motorcycle repair', sub_th: 'รถเสีย ยางรั่ว สตาร์ทไม่ติด ช่างไปซ่อมให้ถึงที่', sub_en: "Breakdown, flat tyre or won't start: a mechanic comes to you", icon: 'wrench', photo_path: null, price_from: null, sort: 40, active: true },
];
/** ไอคอนที่แอดมินเลือกให้หมวดได้ */
export const SERVICE_ICONS = ['truck', 'sparkles', 'shirt', 'wrench', 'home', 'bolt', 'tag', 'bed', 'phone', 'shield', 'swap', 'heart', 'chat'] as const satisfies readonly IconName[];
export const catIcon = (c: Pick<ServiceCategory, 'icon'> | undefined): IconName =>
  (SERVICE_ICONS as readonly string[]).includes(c?.icon ?? '') ? (c!.icon as IconName) : 'sparkles';
export const catName = (c: Pick<ServiceCategory, 'th' | 'en'> | undefined, lang: 'th' | 'en', fallback = '') =>
  c ? (lang === 'en' ? c.en || c.th : c.th) : fallback;
export const catSub = (c: Pick<ServiceCategory, 'sub_th' | 'sub_en'> | undefined, lang: 'th' | 'en') =>
  (c ? (lang === 'en' ? c.sub_en || c.sub_th : c.sub_th) : null) ?? '';
/** รูปหมวด (bucket site-assets สาธารณะ) */
export const catPhotoUrl = (path: string | null | undefined) =>
  path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/site-assets/${path}` : null;
/** "ราคาเริ่มต้น 300 บาท" */
export const catPriceText = (c: Pick<ServiceCategory, 'price_from'> | undefined, lang: 'th' | 'en') =>
  c?.price_from == null ? null : lang === 'en' ? `From ฿${c.price_from.toLocaleString('en-US')}` : `ราคาเริ่มต้น ${c.price_from.toLocaleString('th-TH')} บาท`;
/** ราคาที่ร้านกรอก · กรอกมาแต่ตัวเลข ("350", "1,500") เติมหน่วยบาทให้ */
export const partnerPriceText = (v: string | null, lang: 'th' | 'en') => {
  const p = v?.trim();
  if (!p) return null;
  return /^[0-9][0-9,]*(\.[0-9]+)?$/.test(p) ? (lang === 'en' ? `฿${p}` : `${p} บาท`) : p;
};
/** หมวดที่เปิดอยู่ เรียงตามลำดับที่แอดมินตั้ง */
export const activeCategories = (cats: ServiceCategory[]) => cats.filter((c) => c.active).sort((a, b) => a.sort - b.sort || a.key.localeCompare(b.key));
export const catOf = (cats: ServiceCategory[], key: string) => cats.find((c) => c.key === key);

/** บริการที่เปิดรับสมัครพาร์ทเนอร์อยู่ · ว่าง = ปิดรับ (แอดมินปิดรับ ปิดทุกบริการ หรือปิดทุกโซน) */
export function openPartnerServices(
  s: { partner_signup_open?: boolean; partner_services_closed?: string[]; partner_zones_closed?: string[] } | null | undefined,
  cats: ServiceCategory[] = DEFAULT_CATEGORIES,
): ServiceKey[] {
  if (!s?.partner_signup_open) return [];
  const closedZones = s.partner_zones_closed ?? [];
  const anyZone = Object.values(AREAS).some((a) => (a.z as readonly string[]).some((z) => !closedZones.includes(z)));
  return anyZone ? activeCategories(cats).map((c) => c.key).filter((k) => !(s.partner_services_closed ?? []).includes(k)) : [];
}
export const isServiceKey = (k: unknown, cats: ServiceCategory[] = DEFAULT_CATEGORIES): k is ServiceKey =>
  typeof k === 'string' && cats.some((c) => c.key === k);

export interface ServicePartner {
  id: number; service: ServiceKey; name: string; detail: string | null; price_text: string | null; zones: string[];
  phone: string | null; line_id: string | null; /** ลิงก์เต็ม https://www.facebook.com/... */ facebook?: string | null; sort: number; active: boolean;
  /** path ใน bucket room-photos: หน้าร้าน 1 รูป · ผลงานไม่เกิน 4 รูป (MAX_WORK_PHOTOS) */
  shop_photo: string | null; work_photos: string[];
  /** ชื่อ-นามสกุลตามบัตร จาก partner_owner_names() · มีเฉพาะร้านที่ยินยอมให้แสดงชื่อ */
  owner_name?: string | null;
  /** เวลาที่พาร์ทเนอร์ยินยอมให้แสดงข้อมูล (PDPA) · มีเฉพาะฝั่งแอดมิน หน้าสาธารณะไม่ได้ select */
  consent_at?: string | null;
}

/** ลิงก์เพิ่มเพื่อน LINE · @ = บัญชีทางการ (line.me/R/ti/p/@id) · ไม่มี @ = บัญชีส่วนตัว (line.me/ti/p/~id) */
export const lineUrl = (id: string) => {
  const v = id.trim();
  return v.startsWith('@') ? `https://line.me/R/ti/p/${encodeURIComponent(v)}` : `https://line.me/ti/p/~${encodeURIComponent(v)}`;
};
/** รูปผลงานสูงสุดต่อร้าน (ฐานข้อมูลตรวจซ้ำ) */
export const MAX_WORK_PHOTOS = 4;
/**
 * แปลงลิงก์หรือชื่อผู้ใช้ Facebook ที่พาร์ทเนอร์กรอก เป็นลิงก์เต็ม https://www.facebook.com/... · null = ไม่ใช่ Facebook
 * ตัด query ที่ติดมาตอนกดแชร์ทิ้ง เหลือแค่ id ของ profile.php (รูปแบบเดียวกับ check ในฐานข้อมูล)
 */
export function fbUrl(input: string): string | null {
  const v = input.trim();
  if (/^@?[A-Za-z0-9.]{3,50}$/.test(v) && !/^(www\.)?(facebook|fb)\.com$/i.test(v)) return `https://www.facebook.com/${v.replace(/^@/, '')}`;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { return null; }
  if (!/^((www|m|web|th-th)\.)?(facebook|fb)\.com$/i.test(u.hostname)) return null;
  const id = u.searchParams.get('id');
  const path = u.pathname === '/profile.php' ? (id ? `/profile.php?id=${id}` : '') : u.pathname.replace(/\/+$/, '');
  const url = `https://www.facebook.com${path}`;
  return url.length <= 300 && /^https:\/\/www\.facebook\.com\/(profile\.php\?id=[0-9]{5,20}|[A-Za-z0-9._%/-]+)$/.test(url) ? url : null;
}
/** ลิงก์โทร: เหลือเฉพาะตัวเลขและ + */
export const telUrl = (phone: string) => `tel:${phone.replace(/[^0-9+]/g, '')}`;

/** เปิดแสดงได้ไหม: ต้องสมัครผ่านเว็บ ยืนยันตัวตนผ่าน และไม่ถูกระงับ (ฐานข้อมูลบังคับซ้ำ) */
export const ownerOk = (p: { owner_id: string | null; verify_status: string | null; banned: boolean | null }) => !!p.owner_id && p.verify_status === 'approved' && !p.banned;
