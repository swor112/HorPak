// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('@/lib/refresh-cache', () => ({ refreshAll: async () => {} }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));

import ServiceCategoryAdmin, { categoryMissing } from '@/app/(site)/admin/ServiceCategoryAdmin';
import { DEFAULT_CATEGORIES } from '@/lib/services';

const d = (o = {}) => ({ key: 'aircon', th: 'ล้างแอร์', en: '', sub_th: '', sub_en: '', icon: 'sparkles', price: '', sort: '40', active: true, photo_path: null, ...o });

describe('แอดมิน: ตรวจข้อมูลหมวดบริการก่อนบันทึก', () => {
  it('ข้อมูลครบ → ผ่าน', () => {
    expect(categoryMissing(d(), true, ['move'])).toBeNull();
    expect(categoryMissing(d({ price: '500' }), true, ['move'])).toBeNull();
  });
  it('รหัสหมวดผิดรูปแบบ / ซ้ำ', () => {
    expect(categoryMissing(d({ key: 'แอร์' }), true, [])).toMatch(/รหัสหมวด/);
    expect(categoryMissing(d({ key: '1abc' }), true, [])).toMatch(/รหัสหมวด/);
    expect(categoryMissing(d({ key: 'move' }), true, ['move'])).toBe('มีรหัสหมวดนี้แล้ว');
    expect(categoryMissing(d({ key: 'move' }), false, ['move'])).toBeNull();
  });
  it('ไม่มีชื่อไทย / ราคาไม่ใช่ตัวเลขบาท', () => {
    expect(categoryMissing(d({ th: ' ' }), true, [])).toBe('ใส่ชื่อหมวด (ไทย)');
    expect(categoryMissing(d({ price: '-5' }), true, [])).toMatch(/ราคาเริ่มต้น/);
    expect(categoryMissing(d({ price: '99.5' }), true, [])).toMatch(/ราคาเริ่มต้น/);
  });
});

describe('แอดมิน: ตารางหมวดบริการ', () => {
  it('แสดงทุกหมวด ราคาเริ่มต้น สถานะ และปุ่มเพิ่มหมวด · หมวดที่มีพาร์ทเนอร์ลบไม่ได้', () => {
    const cats = [{ ...DEFAULT_CATEGORIES[0], price_from: 800 }, { ...DEFAULT_CATEGORIES[1], active: false }];
    const html = renderToStaticMarkup(<ServiceCategoryAdmin cats={cats} counts={{ move: 2 }} />);
    expect(html).toContain('800 บาท');
    expect(html).toContain('ปิด');
    expect(html).toContain('+ เพิ่มหมวดบริการ');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const rows = [...doc.querySelectorAll('tbody tr')];
    expect(rows[0].textContent).not.toContain('ลบ');
    expect(rows[1].textContent).toContain('ลบ');
  });
});

describe('ฐานข้อมูล: migration หมวดบริการ', () => {
  const sql = readFileSync('supabase/migrations/20261220000014_service_categories.sql', 'utf8');
  it('เลิกล็อก 3 หมวด: ใช้ foreign key ไปที่ service_categories', () => {
    expect(sql).toMatch(/drop constraint if exists service_partners_service_check/);
    expect(sql).toMatch(/references public\.service_categories \(key\)/);
  });
  it('แก้ข้อมูลได้เฉพาะแอดมิน · รูปต้องอยู่ที่ services/<key>-<เวลา>', () => {
    for (const fn of ['admin_save_service_category', 'admin_delete_service_category', 'admin_set_partner_price'])
      expect(sql).toMatch(new RegExp(`function public\\.${fn}[\\s\\S]*?if not public\\.is_admin\\(\\)`));
    expect(sql).toMatch(/name ~ '\^services\/\[a-z\]/);
  });
  it('ลบหมวดที่มีพาร์ทเนอร์ไม่ได้', () => {
    expect(sql).toMatch(/หมวดนี้มีพาร์ทเนอร์อยู่ ลบไม่ได้/);
  });
});
