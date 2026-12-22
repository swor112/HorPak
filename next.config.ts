import type { NextConfig } from 'next';
import { buildCsp } from './lib/csp';

/** security headers: กัน clickjacking, MIME sniffing, และจำกัดการรั่วของ referrer */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // ไม่บอกว่าเว็บใช้เทคโนโลยีอะไร
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // CSP ของหน้าเว็บมี nonce จึงใส่ใน proxy.ts · ที่นี่ใส่เฉพาะ path ที่ matcher ของ proxy ยกเว้นไว้ (ต้องตรงกัน)
      {
        source: '/:path(_next/static.*|_next/image.*|rooms/.*|favicon\\.ico|hero\\.jpg|robots\\.txt|sitemap\\.xml)',
        headers: [{ key: 'Content-Security-Policy', value: buildCsp() }],
      },
    ];
  },
};

export default nextConfig;
