import { describe, expect, it } from 'vitest';
import { safeNext } from '@/lib/safe-next';

describe('safeNext', () => {
  it('keeps paths inside the site', () => {
    expect(safeNext('/seller')).toBe('/seller');
    expect(safeNext('/welcome?type=owner&next=%2Fseller#x')).toBe('/welcome?type=owner&next=%2Fseller#x');
    expect(safeNext('/')).toBe('/');
  });

  it('rejects links to other sites', () => {
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', '\\\\evil.com', 'evil.com', '/\t/evil.com', '/\n/evil.com', '/\r\\evil.com', '/%09/evil.com\t']) {
      expect(safeNext(bad, '/home')).toBe('/home');
    }
  });

  it('rejects encoded / dot-segment / scheme tricks', () => {
    for (const bad of ['%2F%2Fevil.com', '/%5C/evil.com\\', '/.//evil.com', '/..//evil.com', '/a/../..//evil.com', 'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '/\u0000/evil.com', ' /evil', '/\x7f/evil.com']) {
      expect(safeNext(bad, '/home'), bad).toBe('/home');
    }
    // %2F%2F ที่อยู่หลัง / ยังเป็น path ในเว็บ (เบราว์เซอร์ไม่ถอดรหัสเป็น //) จึงปลอดภัย
    expect(safeNext('/%2F%2Fevil.com')).toBe('/%2F%2Fevil.com');
    expect(new URL(safeNext('/%2F%2Fevil.com'), 'https://horpak.example').host).toBe('horpak.example');
  });

  it('falls back when empty', () => {
    expect(safeNext(null)).toBe('/');
    expect(safeNext('', '/welcome')).toBe('/welcome');
  });
});
