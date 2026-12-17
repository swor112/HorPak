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
 * CSP ช่วงทดลอง (Report-Only): เบราว์เซอร์แค่รายงานใน console ไม่บล็อกอะไร
 * - script 'unsafe-inline': สคริปต์ inline ของ Next ไม่มี nonce · nonce ต้องทำใน proxy.ts ทุก request
 *   และ proxy ไม่ได้รันทุก path (ยกเว้น demo/rooms/hero.jpg) จึงยังไม่ทำในรอบนี้
 * - style 'unsafe-inline': CSS ธีมใน <style> ของ app/layout.tsx และ style={} ใน component
 * - dev ต้องมี 'unsafe-eval' (React ใช้ eval แสดง error) และ ws: สำหรับ HMR
 * - ไม่ใส่ upgrade-insecure-requests เพราะใช้ไม่ได้ในโหมด Report-Only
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
  { key: 'Content-Security-Policy-Report-Only', value: csp },
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // ไม่บอกว่าเว็บใช้เทคโนโลยีอะไร
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
