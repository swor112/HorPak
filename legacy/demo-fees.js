/* ค่าบริการแบบเก่า ใช้เฉพาะต้นแบบ /demo (ข้อมูลจำลอง ไม่ต่อฐานข้อมูล) · เว็บจริงใช้ค่าจอง 3% แทนแล้ว */
export const SELLER_FEE = 79;
export const STU_RATE = 0.015;
export const RES_RATE = 0.02;
export const OWNER_WIN_H = 2;
export const resFee = (l) => Math.round((l.dep || 0) * RES_RATE);
export const stuFee = (l) => Math.round((l.kind === 'resale' ? l.ask || 0 : l.month) * STU_RATE);
