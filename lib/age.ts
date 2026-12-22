/** อายุที่ต้องมีผู้ปกครองยินยอม (ไม่ถึง 20 ปีบริบูรณ์) และอายุต่ำสุดที่สมัครเองได้ · ฐานข้อมูลตรวจซ้ำใน accept_terms */
export const ADULT_AGE = 20;
export const MIN_AGE = 10;

/** วันนี้ตามเวลาไทย [ปี ค.ศ., เดือน, วัน] */
export const todayTH = (now = Date.now()): [number, number, number] => {
  const d = new Date(now + 7 * 3_600_000);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
};

/** จำนวนวันในเดือน (ปี ค.ศ.) */
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** อายุเต็มปี · null = วันที่ไม่มีจริงหรืออยู่ในอนาคต */
export function ageOf(y: number, m: number, d: number, now = Date.now()): number | null {
  if (!y || !m || !d || m > 12 || d > daysInMonth(y, m)) return null;
  const [ty, tm, td] = todayTH(now);
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  return age < 0 ? null : age;
}
