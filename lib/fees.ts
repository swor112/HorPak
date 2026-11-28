import { RES_RATE, STU_RATE } from './config';
import type { ListingKind } from './config';

type Priced = { kind: ListingKind; month: number; ask?: number };

/** ค่าบริการคนปล่อยต่อสัญญา: 2% ของมูลค่าสัญญา (ปัดเป็นบาท) */
export const resFee = (l: { ask?: number }) => Math.round((l.ask || 0) * RES_RATE);

/** ค่าบริการนักศึกษา: 1.5% ของค่าห้องต่อเดือน หรือราคาขายต่อสัญญา ไม่มีขั้นต่ำ */
export const stuFee = (l: Priced) => Math.round((l.kind === 'resale' ? l.ask || 0 : l.month) * STU_RATE);
