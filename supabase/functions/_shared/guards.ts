// ฟังก์ชันตรวจแบบ pure ที่ edge function ใช้ร่วมกัน (slip, pdpa)
// ห้าม import npm: หรือใช้ Deno.* ในไฟล์นี้ เพื่อให้ vitest ฝั่ง Node ทดสอบได้ (tests/edge-guards.test.ts)

/** โดเมนเว็บที่เรียก edge function ได้ เมื่อยังไม่ได้ตั้ง secret ALLOWED_ORIGINS */
export const DEFAULT_ORIGINS = 'https://horsure.com,https://www.horsure.com,https://horpak-beta.vercel.app,http://localhost:3000';

/** แปลงค่า ALLOWED_ORIGINS (คั่นด้วย ,) เป็นรายการ · ค่าว่าง = ใช้ DEFAULT_ORIGINS */
export function parseOrigins(raw: string | null | undefined): string[] {
  return (raw || DEFAULT_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean);
}

/** header CORS: ตอบเฉพาะโดเมนในรายการ · โดเมนอื่นได้ค่าโดเมนแรกในรายการ (ไม่ตรงกับตัวเอง เบราว์เซอร์จึงอ่านผลไม่ได้) */
export function corsFor(origin: string | null | undefined, allowed: string[], extraHeaders = ''): Record<string, string> {
  const o = origin ?? '';
  return {
    'Access-Control-Allow-Origin': allowed.includes(o) ? o : (allowed[0] ?? 'null'),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' + (extraHeaders ? `, ${extraHeaders}` : ''),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

/** path สลิปต้องอยู่ในโฟลเดอร์ของผู้เรียกและเป็นรูปแบบเดียวกับ storage policy (กันอ่านไฟล์คนอื่น/ไฟล์แปลก) */
export function isSlipPathOk(path: unknown, uid: string): path is string {
  return typeof path === 'string' && path.length <= 200 && !!uid && path.startsWith(`${uid}/`)
    && /^[0-9a-f-]+\/[A-Za-z0-9_-]+\.(jpe?g|png|webp)$/.test(path);
}

/** ส่งสลิปตรวจได้สูงสุดกี่ครั้งต่อวันต่อคน (กันใช้โควตา SlipOK หมด) */
export const DAILY_LIMIT = 15;

/** count = จำนวนแถวใน 24 ชม. "รวมแถวที่เพิ่งจองไว้ของครั้งนี้แล้ว" (insert ก่อน count) · เกิน limit = ปฏิเสธ */
export function overQuota(count: number | null | undefined, limit = DAILY_LIMIT): boolean {
  return (count ?? 0) > limit;
}
