/**
 * ตรวจตัวแปรจำเป็นตอนเซิร์ฟเวอร์เริ่มทำงาน (Next เรียก register ครั้งเดียวก่อนรับ request)
 * ขาดตัวไหนให้หยุดพร้อมบอกชื่อ ดีกว่าเปิดเว็บแล้วพังกลางทางด้วย error ที่อ่านไม่รู้เรื่อง
 * - ข้ามตอน `next build` (CI ไม่มี env และหน้าเป็น dynamic ทั้งหมด ไม่ต่อฐานข้อมูลตอน build)
 * - ข้ามตอนรัน vitest (ไม่ได้โหลดไฟล์นี้อยู่แล้ว แต่กันไว้)
 * - ตัวแปรเสริม (NEXT_PUBLIC_PROMPTPAY_ID) ไม่ตรวจที่นี่ ไม่มีแล้วฟีเจอร์ QR ปิดตัวเอง
 */
const REQUIRED = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] as const;

export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return; // อ่าน env แบบชื่อแปรผันได้เฉพาะ Node
  if (process.env.NEXT_PHASE === 'phase-production-build' || process.env.VITEST) return;
  const missing = REQUIRED.filter((k) => !process.env[k]?.trim());
  if (missing.length) {
    throw new Error(`ขาดตัวแปรสภาพแวดล้อม: ${missing.join(', ')} (ดู .env.example และตั้งค่าในหน้า Environment Variables ของ Vercel)`);
  }
  try {
    new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  } catch {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL ไม่ใช่ URL ที่ถูกต้อง');
  }
}
