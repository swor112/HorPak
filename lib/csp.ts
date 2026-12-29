/** origin ของ Supabase จาก env ตอน build · ไม่มี env (เช่นใน CI) ใช้ wildcard ของ supabase.co แทน */
function supabaseOrigins() {
  try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    return { http: u.origin, ws: `wss://${u.host}` };
  } catch {
    return { http: 'https://*.supabase.co', ws: 'wss://*.supabase.co' };
  }
}

/**
 * CSP แบบบังคับใช้ (enforce): เบราว์เซอร์บล็อกของที่ไม่อยู่ในรายการ
 * - script: รันได้เฉพาะแท็กที่มี nonce ของ request นั้น (proxy.ts สุ่มให้ Next ใส่ในแท็กเอง) และสคริปต์ที่แท็กนั้นโหลดต่อ
 *   ไม่ส่ง nonce = ไฟล์ที่ไม่ผ่าน proxy (รูป, _next/static) ไม่ให้รันสคริปต์ inline เลย
 * - style 'unsafe-inline': CSS ธีมใน <style> ของ app/layout.tsx และ style={} ใน component (nonce ใช้กับ style={} ไม่ได้)
 * - dev ต้องมี 'unsafe-eval' (React ใช้ eval แสดง error) และ ws: สำหรับ HMR · production ไม่มีทั้งสองอย่าง
 * - ไม่ใส่ upgrade-insecure-requests: ทุกไฟล์มาจากโดเมนเดียวกันหรือ https อยู่แล้ว (HSTS คุมบน Vercel)
 *   และจะทำให้ `next start` บน http://localhost โหลดไฟล์ไม่ขึ้น
 * - เพิ่มโดเมนภายนอกใหม่ (รูป ฟอนต์ API) ต้องเพิ่มที่นี่ ไม่งั้นโดนบล็อก
 */
export function buildCsp(nonce?: string) {
  const isDev = process.env.NODE_ENV === 'development';
  const sb = supabaseOrigins();
  return [
    "default-src 'self'",
    `script-src 'self'${nonce ? ` 'nonce-${nonce}' 'strict-dynamic'` : ''}${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' data: blob: ${sb.http} https://dbdregistered.dbd.go.th`,
    `connect-src 'self' ${sb.http} ${sb.ws}${isDev ? ' ws:' : ''}`,
    "frame-src 'none'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
