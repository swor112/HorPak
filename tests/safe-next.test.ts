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

  it('falls back when empty', () => {
    expect(safeNext(null)).toBe('/');
    expect(safeNext('', '/welcome')).toBe('/welcome');
  });
});
