import { BOOKING_RATE } from './config';
import type { ListingKind } from './config';

type Priced = { kind: ListingKind; month: number; ask?: number | null; deposit?: number | null };

/**
 * ฐานที่ใช้คิดค่าจอง (ต้องตรงกับ booking_base_price ในฐานข้อมูล 20261218000006):
 * หอให้เช่า / บ้านเช่า = เงินประกัน (ถ้าไม่เก็บประกันใช้ค่าห้องต่อเดือนแทน กันค่าจองเหลือ 1 บาท)
 * · ขายต่อสัญญา = ราคาขายต่อสัญญา (ไม่ใช่เงินประกัน)
 */
export const bookingBase = (l: Priced) =>
  l.kind === 'resale' ? l.ask ?? l.month : (l.deposit ?? 0) > 0 ? (l.deposit as number) : l.month;

/** ค่าจองห้อง: 3% ของฐาน ปัดเป็นบาท ขั้นต่ำ 1 บาท (ต้องตรงกับ create_request ในฐานข้อมูล) */
export const bookingFee = (l: Priced, rate = BOOKING_RATE) => Math.max(Math.round(bookingBase(l) * rate), 1);
