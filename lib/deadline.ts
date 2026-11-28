import { CLOSE_HOUR, MIN, OPEN_HOUR, WIN_H } from './config';

/**
 * หาเวลาหมดอายุของกรอบ 3 ชม. โดยนับเฉพาะช่วง 08:00–20:00
 * เช่น ขอ 18:17 → หมดเวลา 09:17 วันถัดไป
 *
 * ใช้เวลาท้องถิ่นของเครื่องที่รัน · ตอนย้ายไปรันบนเซิร์ฟเวอร์ต้องตั้ง TZ=Asia/Bangkok
 */
export function deadline(t: number, hours = WIN_H): number {
  let d = new Date(t);
  let left = hours * 60;
  while (left > 0) {
    const h = d.getHours() + d.getMinutes() / 60;
    if (h < OPEN_HOUR) { d.setHours(OPEN_HOUR, 0, 0, 0); continue; }
    if (h >= CLOSE_HOUR) { d.setDate(d.getDate() + 1); d.setHours(OPEN_HOUR, 0, 0, 0); continue; }
    const end = new Date(d);
    end.setHours(CLOSE_HOUR, 0, 0, 0);
    const can = (+end - +d) / MIN;
    if (can >= left) { d = new Date(+d + left * MIN); left = 0; }
    else { left -= can; d = end; }
  }
  return +d;
}
