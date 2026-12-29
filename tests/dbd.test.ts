import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { buildCsp } from '@/lib/csp';
import { DBD_CODE, isDbdHost } from '@/lib/dbd';

describe('เครื่องหมาย DBD Registered', () => {
  it('แสดงเฉพาะโดเมนที่จดทะเบียน', () => {
    expect(['horsure.com', 'www.horsure.com'].every(isDbdHost)).toBe(true);
    expect(['horpak-beta.vercel.app', 'localhost:3000', 'horsure.com.evil.com', 'xhorsure.com', '', null].some(isDbdHost)).toBe(false);
  });
  it('โค้ดของกรมไม่ถูกแก้', () => {
    expect(createHash('sha256').update(DBD_CODE).digest('hex')).toBe('4977d106827faf6eea00a0118c7f318d9dd4011489041e1908ca5da26312a54c');
  });
  it('CSP อนุญาตรูปจากเว็บกรม', () => {
    expect(buildCsp('x')).toMatch(/img-src [^;]*https:\/\/dbdregistered\.dbd\.go\.th/);
  });
});
