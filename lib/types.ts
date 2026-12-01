import type { AreaKey, BadgeKey, ListingKind } from './config';

/** บัญชีผู้ลงประกาศ (เจ้าของหอ หรือคนปล่อยต่อสัญญา) */
export interface Owner {
  name: string;
  dorm?: string;
  phone: string;
  line: string;
  /** สถานะยืนยันตัวตน */
  vst?: 'none' | 'pending' | 'approved' | 'rejected';
  /** รอบบิล 79 บาทหมดอายุเมื่อไร (ms) · null = ไม่มีรอบ */
  bill?: number | null;
  /** ครบ 30 วันแล้วยังไม่จ่ายรอบใหม่ */
  ended?: boolean;
}

export interface Review { n: string; s: number; t: string }

/** 1 ประกาศ = 1 ห้อง */
export interface Listing {
  id: number;
  own: string;
  imgs: string[];
  kind: ListingKind;
  area: AreaKey;
  zone: string;
  name: string;
  room: string;
  floor: number;
  ac: boolean;
  month: number;
  term: number;
  dep: number;
  extra: number;
  /** ขายต่อสัญญา: มูลค่าสัญญา / ราคาขายต่อ */
  ask?: number;
  /** ขายต่อสัญญา: เดือนที่สัญญาสิ้นสุด (YYYY-MM) */
  end?: string;
  water: number;
  elec: number;
  dist: string;
  perk?: string;
  badges: BadgeKey[];
  reviews: Review[];
}

/** (ต้นแบบ /demo) สถานะคำขอติดต่อแบบเก่า: wait = รอผู้ลงประกาศจ่าย (ล็อกห้อง) | stpay = รอนักศึกษาจ่าย 1.5% | open = จ่ายครบ | expired | cancelled */
export type OrderStatus = 'wait' | 'stpay' | 'open' | 'expired' | 'cancelled';
