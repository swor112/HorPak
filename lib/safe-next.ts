/**
 * รับเฉพาะ path ภายในเว็บสำหรับพาไปต่อหลังล็อกอิน (กันลิงก์หลอกพาไปเว็บอื่น)
 * ปฏิเสธ: ลิงก์เต็ม, //host, \host และตัวอักษรควบคุม (tab / ขึ้นบรรทัด) ที่เบราว์เซอร์ตัดทิ้งแล้วกลายเป็น //host
 */
export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  if (!raw || !raw.startsWith('/') || /[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  try {
    const base = 'http://local.invalid';
    const u = new URL(raw, base);
    if (u.origin !== base || u.pathname.startsWith('//')) return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
