import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';
const supabase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
const supabaseWs = supabase.replace(/^https:/, 'wss:');

/** Content-Security-Policy: บอกเบราว์เซอร์ว่าโหลดสคริปต์/รูป/ฟอนต์/เชื่อมต่อได้จากที่ไหนบ้าง
 *  ถ้ามีคนฝังสคริปต์ได้ (XSS) สคริปต์นั้นจะส่งข้อมูลออกไปเว็บอื่นหรือโหลดโค้ดจากข้างนอกไม่ได้
 *  · script/style ยังต้องมี 'unsafe-inline' เพราะ Next ใส่สคริปต์ inline และหน้าเว็บใช้ style ตรงๆ
 *    (แบบ nonce เข้มกว่า แต่บังคับทุกหน้าเป็น dynamic และแคชไม่ได้)
 *  · เพิ่มบริการภายนอกใหม่ (เช่น analytics, แผนที่ฝัง) ต้องเพิ่มโดเมนที่นี่ ไม่งั้นจะถูกบล็อก */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${supabase}`,
  `connect-src 'self' ${supabase} ${supabaseWs}`,
  "frame-src https://challenges.cloudflare.com", // กล่องยืนยันว่าไม่ใช่บอท (Turnstile)
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

/** security headers: กัน clickjacking, MIME sniffing, XSS และจำกัดการรั่วของ referrer */
const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // ไม่บอกว่าเว็บใช้เทคโนโลยีอะไร
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
