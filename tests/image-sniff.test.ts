import { describe, expect, it } from 'vitest';
import { sniffBytes } from '@/lib/image';

const b = (...x: number[]) => new Uint8Array(x);
const s = (t: string) => new TextEncoder().encode(t);

describe('sniffBytes', () => {
  it('recognizes real image headers', () => {
    expect(sniffBytes(b(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe('jpeg');
    expect(sniffBytes(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('png');
    expect(sniffBytes(s('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp');
    expect(sniffBytes(s('%PDF-1.7\n'))).toBe('pdf');
  });
  it('rejects files that only pretend to be images', () => {
    expect(sniffBytes(s('<html><script>alert(1)</script>'))).toBeNull();
    expect(sniffBytes(s('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffBytes(s('MZ\x90\0\x03\0\0\0'))).toBeNull(); // Windows .exe
    expect(sniffBytes(s('PK\x03\x04'))).toBeNull(); // zip
    expect(sniffBytes(s('RIFF\0\0\0\0AVI '))).toBeNull();
    expect(sniffBytes(b())).toBeNull();
  });
});
