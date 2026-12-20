import type { IconName } from '@/components/site/Icon';
import { AREAS } from './config';

/**
 * บริการเสริม (รองจากหอพัก/บ้านเช่า) · พาร์ทเนอร์ที่แอดมินเพิ่มเอง
 * เว็บไม่เก็บค่าบริการหรือเปอร์เซ็นต์ ลูกค้าติดต่อพาร์ทเนอร์โดยตรง
 */
export const SERVICES = {
  move: { th: 'รับย้ายหอ', en: 'Moving', icon: 'truck', sub: ['ขนของย้ายหอ ย้ายบ้าน', 'Move your stuff between dorms or houses'] },
  clean: { th: 'ทำความสะอาดห้อง', en: 'Room cleaning', icon: 'sparkles', sub: ['ทำความสะอาดก่อนเข้าอยู่ หรือก่อนย้ายออก', 'Clean before moving in or out'] },
  laundry: { th: 'รับซักผ้า', en: 'Laundry', icon: 'shirt', sub: ['ซัก อบ พับ รับส่งถึงที่พัก', 'Wash, dry, fold, pickup & delivery'] },
} as const satisfies Record<string, { th: string; en: string; icon: IconName; sub: readonly [string, string] }>;
export type ServiceKey = keyof typeof SERVICES;
export const SERVICE_KEYS = Object.keys(SERVICES) as ServiceKey[];
/** บริการที่เปิดรับสมัครพาร์ทเนอร์อยู่ · ว่าง = ปิดรับ (แอดมินปิดรับ ปิดทุกบริการ หรือปิดทุกโซน) */
export function openPartnerServices(s: { partner_signup_open?: boolean; partner_services_closed?: string[]; partner_zones_closed?: string[] } | null | undefined): ServiceKey[] {
  if (!s?.partner_signup_open) return [];
  const closedZones = s.partner_zones_closed ?? [];
  const anyZone = Object.values(AREAS).some((a) => (a.z as readonly string[]).some((z) => !closedZones.includes(z)));
  return anyZone ? SERVICE_KEYS.filter((k) => !(s.partner_services_closed ?? []).includes(k)) : [];
}
export const isServiceKey = (k: unknown): k is ServiceKey => typeof k === 'string' && Object.hasOwn(SERVICES, k);

export interface ServicePartner {
  id: number; service: ServiceKey; name: string; detail: string | null; price_text: string | null; zones: string[];
  phone: string | null; line_id: string | null; sort: number; active: boolean;
  /** เวลาที่พาร์ทเนอร์ยินยอมให้แสดงข้อมูล (PDPA) · มีเฉพาะฝั่งแอดมิน หน้าสาธารณะไม่ได้ select */
  consent_at?: string | null;
}

/** ลิงก์เพิ่มเพื่อน LINE · @ = บัญชีทางการ (line.me/R/ti/p/@id) · ไม่มี @ = บัญชีส่วนตัว (line.me/ti/p/~id) */
export const lineUrl = (id: string) => {
  const v = id.trim();
  return v.startsWith('@') ? `https://line.me/R/ti/p/${encodeURIComponent(v)}` : `https://line.me/ti/p/~${encodeURIComponent(v)}`;
};
/** ลิงก์โทร: เหลือเฉพาะตัวเลขและ + */
export const telUrl = (phone: string) => `tel:${phone.replace(/[^0-9+]/g, '')}`;
