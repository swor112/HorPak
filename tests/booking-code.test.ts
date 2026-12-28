import { describe, expect, it } from 'vitest';
import { bookingCodeTerm } from '@/lib/bookings';

describe('bookingCodeTerm (แอดมินค้นหารหัสการจอง)', () => {
  it('ตัวเล็ก เว้นวรรค ขีด และ # ใช้ค้นหาได้', () => {
    for (const raw of ['HS35A1B2', 'hs35a1b2', ' #HS35-A1B2 ', 'รหัส HS35 A1B2']) expect(bookingCodeTerm(raw)).toBe('HS35A1B2');
  });
  it('อักขระพิเศษของ ilike ไม่หลุดเข้าไปในคำค้น', () => {
    expect(bookingCodeTerm('%_,()*\\')).toBe('');
    expect(bookingCodeTerm('H%S_35')).toBe('HS35');
  });
  it('ว่างหรือไม่มีตัวอักษรอังกฤษเลย = ว่าง', () => {
    for (const raw of [undefined, null, '', '   ', 'สวัสดี']) expect(bookingCodeTerm(raw)).toBe('');
  });
});
