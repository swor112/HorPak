import { describe, expect, it } from 'vitest';
import { SERVICE_KEYS, isServiceKey, lineUrl, telUrl } from '@/lib/services';

describe('บริการเสริม', () => {
  it('มี 3 บริการ: ย้ายของ ทำความสะอาด ซักผ้า', () => {
    expect(SERVICE_KEYS).toEqual(['move', 'clean', 'laundry']);
  });
  it('isServiceKey กันค่าแปลก', () => {
    expect(isServiceKey('clean')).toBe(true);
    expect(isServiceKey('toString')).toBe(false);
    expect(isServiceKey('rent')).toBe(false);
    expect(isServiceKey(undefined)).toBe(false);
  });
  it('ลิงก์ LINE แยกบัญชีทางการกับส่วนตัว', () => {
    expect(lineUrl('@horsure')).toBe('https://line.me/R/ti/p/%40horsure');
    expect(lineUrl('aek.move')).toBe('https://line.me/ti/p/~aek.move');
  });
  it('ลิงก์โทรเหลือแต่ตัวเลข', () => {
    expect(telUrl('081-234 5678')).toBe('tel:0812345678');
  });
});
