import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';

/** origin ของ Supabase จาก env ตอน build · ไม่มี env (เช่นใน CI) ใช้ wildcard ของ supabase.co แทน */
function supabaseOrigins() {
  try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    return { http: u.origin, ws: `wss://${u.host}` };
  } catch {
    return { http: 'https://*.supabase.co', ws: 'wss://*.supabase.co' };
  }
}
const sb = supabaseOrigins();

/**
 * CSP แบบบังคับใช้ (enforce): เบราว์เซอร์บล็อกของที่ไม่อยู่ในรายการ
 * - script 'unsafe-inline': สคริปต์ inline ของ Next ไม่มี nonce · nonce ต้องสร้างใน proxy.ts ทุก request
 *   และ proxy ไม่ได้รันทุก path (ยกเว้น demo/rooms/hero.jpg) จึงยังไม่ทำในรอบนี้ (ดูข้อเสนอในรายงาน 2026-12-19)
 * - style 'unsafe-inline': CSS ธีมใน <style> ของ app/layout.tsx และ style={} ใน component
 * - dev ต้องมี 'unsafe-eval' (React ใช้ eval แสดง error) และ ws: สำหรับ HMR · production ไม่มีทั้งสองอย่าง
 * - ไม่ใส่ upgrade-insecure-requests: ทุกไฟล์มาจากโดเมนเดียวกันหรือ https อยู่แล้ว (HSTS คุมบน Vercel)
 *   และจะทำให้ `next start` บน http://localhost โหลดไฟล์ไม่ขึ้น
 * - เพิ่มโดเมนภายนอกใหม่ (รูป ฟอนต์ API) ต้องเพิ่มที่นี่ ไม่งั้นโดนบล็อก
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${sb.http}`,
  `connect-src 'self' ${sb.http} ${sb.ws}${isDev ? ' ws:' : ''}`,
  "frame-src 'none'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** security headers: กัน clickjacking, MIME sniffing, และจำกัดการรั่วของ referrer */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'Content-Security-Policy', value: csp },
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // ไม่บอกว่าเว็บใช้เทคโนโลยีอะไร
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
