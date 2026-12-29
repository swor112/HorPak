import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, activeCategories, catIcon, catName, catPriceText, catPhotoUrl, isServiceKey, lineUrl, partnerPriceText, telUrl } from '@/lib/services';

describe('บริการเสริม', () => {
  it('หมวดตั้งต้น 4 หมวด: ย้ายหอ ทำความสะอาด ซักผ้า ช่างซ่อมรถจักรยานยนต์ (ตรงกับ migration)', () => {
    expect(DEFAULT_CATEGORIES.map((c) => c.key)).toEqual(['move', 'clean', 'laundry', 'moto_repair']);
  });
  it('isServiceKey กันค่าแปลก และรู้จักหมวดที่แอดมินเพิ่ม', () => {
    expect(isServiceKey('clean')).toBe(true);
    expect(isServiceKey('toString')).toBe(false);
    expect(isServiceKey('rent')).toBe(false);
    expect(isServiceKey(undefined)).toBe(false);
    expect(isServiceKey('aircon', [...DEFAULT_CATEGORIES, { ...DEFAULT_CATEGORIES[0], key: 'aircon' }])).toBe(true);
  });
  it('เรียงตามลำดับ และซ่อนหมวดที่ปิด', () => {
    const cats = [{ ...DEFAULT_CATEGORIES[2], sort: 1 }, { ...DEFAULT_CATEGORIES[0], active: false }, DEFAULT_CATEGORIES[1]];
    expect(activeCategories(cats).map((c) => c.key)).toEqual(['laundry', 'clean']);
  });
  it('ราคาเริ่มต้น · ไม่ตั้ง = ไม่แสดง', () => {
    expect(catPriceText({ price_from: 1500 }, 'th')).toBe('ราคาเริ่มต้น 1,500 บาท');
    expect(catPriceText({ price_from: 1500 }, 'en')).toBe('From ฿1,500');
    expect(catPriceText({ price_from: null }, 'th')).toBeNull();
  });
  it('ไอคอนแปลก → sparkles · ชื่ออังกฤษว่าง → ใช้ไทย · ไม่มีรูป → null', () => {
    expect(catIcon({ icon: '<script>' })).toBe('sparkles');
    expect(catIcon({ icon: 'truck' })).toBe('truck');
    expect(catName({ th: 'ล้างแอร์', en: '' }, 'en')).toBe('ล้างแอร์');
    expect(catPhotoUrl(null)).toBeNull();
    expect(catPhotoUrl('services/aircon-1766200000000.jpg')).toContain('/storage/v1/object/public/site-assets/services/aircon-1766200000000.jpg');
  });
  it('ลิงก์ LINE แยกบัญชีทางการกับส่วนตัว', () => {
    expect(lineUrl('@horsure')).toBe('https://line.me/R/ti/p/%40horsure');
    expect(lineUrl('aek.move')).toBe('https://line.me/ti/p/~aek.move');
  });
  it('ลิงก์โทรเหลือแต่ตัวเลข', () => {
    expect(telUrl('081-234 5678')).toBe('tel:0812345678');
  });
});

describe('partnerPriceText: ราคาที่ร้านกรอก', () => {
  it.each([['350', '350 บาท'], [' 1,500 ', '1,500 บาท'], ['เริ่ม 500 บาท/เที่ยว', 'เริ่ม 500 บาท/เที่ยว'], ['300-500', '300-500'], ['', null], [null, null]])('%s', (a, b) => expect(partnerPriceText(a, 'th')).toBe(b));
  it('อังกฤษใช้ ฿', () => expect(partnerPriceText('350', 'en')).toBe('฿350'));
});
