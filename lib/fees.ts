import { BOOKING_RATE } from './config';
import type { ListingKind } from './config';

type Priced = { kind: ListingKind; month: number; ask?: number | null; deposit?: number | null };

/**
 * ฐานที่ใช้คิดค่าจอง: ห้องหอ = ค่าห้องต่อเดือน · บ้านเช่า = ค่าเช่าเดือนแรก + เงินประกัน
 * · ขายต่อสัญญา = มูลค่าสัญญา (ราคาขายต่อ)
 */
export const bookingBase = (l: Priced) =>
  l.kind === 'resale' ? l.ask ?? l.month : l.kind === 'house' ? l.month + (l.deposit ?? 0) : l.month;

/** ค่าจองห้อง: 3% ของฐาน ปัดเป็นบาท ขั้นต่ำ 1 บาท (ต้องตรงกับ create_request ในฐานข้อมูล) */
export const bookingFee = (l: Priced, rate = BOOKING_RATE) => Math.max(Math.round(bookingBase(l) * rate), 1);
