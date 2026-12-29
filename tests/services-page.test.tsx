// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ServicePartner } from '@/lib/services';

/* ---------- ของปลอม: ไม่ยิงฐานข้อมูล ไม่อ่านคุกกี้ ---------- */
let partners: ServicePartner[] = [];
let loadFail = false;
let lang: 'th' | 'en' = 'th';

vi.mock('@/lib/public-cache', () => ({
  getServicePartners: () => (loadFail ? Promise.reject(new Error('down')) : Promise.resolve(partners)),
  getSettings: () => Promise.resolve({ partner_signup_open: joinOpen }),
  getServiceCategoriesSafe: () => Promise.resolve(cats),
}));
let cats: import('@/lib/services').ServiceCategory[] = [];
let joinOpen = false;
vi.mock('@/lib/i18n-server', async () => {
  const { tr } = await import('@/lib/i18n');
  return { getT: async () => ({ lang, t: tr(lang) }) };
});
vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: (p: React.AnchorHTMLAttributes<HTMLAnchorElement>) => React.createElement('a', p) };
});

import ServicesPage from '@/app/(site)/services/page';
import { DEFAULT_CATEGORIES } from '@/lib/services';

const P = (id: number, service: ServicePartner['service'], name: string, zones: string[]): ServicePartner => ({
  id, service, name, detail: null, price_text: null, zones, phone: '0812345678', line_id: null, sort: id, active: true, shop_photo: null, work_photos: [],
});

const render = async (q: { type?: string; zone?: string } = {}) => {
  const el = await ServicesPage({ searchParams: Promise.resolve(q) });
  const html = renderToStaticMarkup(el);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return { html, names: [...doc.querySelectorAll('.svc-card h3')].map((h) => h.textContent) };
};

beforeEach(() => {
  loadFail = false; lang = 'th'; joinOpen = false;
  cats = DEFAULT_CATEGORIES;
  partners = [
    P(1, 'move', 'ขนย้ายพี่เอก', ['ราชภัฏ', 'ท่าขอนยาง']),
    P(2, 'clean', 'แม่บ้านพี่นุ่น', ['ท่าขอนยาง']),
    P(3, 'laundry', 'ซักอบพับหน้าป้าย', ['หน้าป้าย']),
    P(4, 'move', 'รถกระบะเทคนิค', ['เทคนิค']),
  ];
});

describe('/services: กรองประเภทและโซน', () => {
  it('ไม่มีตัวกรอง → แสดงทุกพาร์ทเนอร์', async () => {
    expect((await render()).names).toEqual(['ขนย้ายพี่เอก', 'แม่บ้านพี่นุ่น', 'ซักอบพับหน้าป้าย', 'รถกระบะเทคนิค']);
  });
  it('type=move → เฉพาะรับย้ายหอ', async () => {
    expect((await render({ type: 'move' })).names).toEqual(['ขนย้ายพี่เอก', 'รถกระบะเทคนิค']);
  });
  it('zone=ท่าขอนยาง → เฉพาะพาร์ทเนอร์ที่รับโซนนั้น (มีหลายโซนก็ติด)', async () => {
    expect((await render({ zone: 'ท่าขอนยาง' })).names).toEqual(['ขนย้ายพี่เอก', 'แม่บ้านพี่นุ่น']);
  });
  it('type + zone ต้องตรงทั้งคู่', async () => {
    expect((await render({ type: 'move', zone: 'ท่าขอนยาง' })).names).toEqual(['ขนย้ายพี่เอก']);
    expect((await render({ type: 'laundry', zone: 'ท่าขอนยาง' })).names).toEqual([]);
  });
  it('type แปลก (rent, toString) → ไม่กรอง ไม่พัง', async () => {
    expect((await render({ type: 'rent' })).names).toHaveLength(4);
    expect((await render({ type: 'toString' })).names).toHaveLength(4);
  });
  it('zone ที่ไม่อยู่ในรายการโซน → ไม่กรอง และไม่สะท้อนค่าที่ผู้ใช้พิมพ์ลงหน้า', async () => {
    const r = await render({ zone: '<script>x</script>' });
    expect(r.names).toHaveLength(4);
    expect(r.html).not.toContain('<script>x');
  });
  it('ไม่เจอในโซน → ข้อความว่าง + ลิงก์ดูทุกโซนที่คงประเภทไว้', async () => {
    const r = await render({ type: 'clean', zone: 'เทคนิค' });
    expect(r.names).toEqual([]);
    expect(r.html).toContain('ยังไม่มีพาร์ทเนอร์ทำความสะอาดห้อง ที่รับงานโซนเทคนิค');
    expect(r.html).toContain('href="/services?type=clean"');
  });
  it('ปุ่มประเภทคงโซนไว้ และกดซ้ำประเภทเดิม = ยกเลิกตัวกรองประเภท', async () => {
    const { html } = await render({ type: 'move', zone: 'ราชภัฏ' });
    expect(html).toContain(`href="/services?zone=${encodeURIComponent('ราชภัฏ')}"`); // ยกเลิก move
    expect(html).toContain(`href="/services?type=clean&amp;zone=${encodeURIComponent('ราชภัฏ')}"`);
  });
  it('โหลดไม่สำเร็จ → แจ้ง error ไม่ใช่ "ยังไม่มีพาร์ทเนอร์"', async () => {
    loadFail = true;
    const { html } = await render();
    expect(html).toContain('โหลดรายการไม่สำเร็จ');
    expect(html).not.toContain('ยังไม่มีพาร์ทเนอร์');
  });
  it('ภาษาอังกฤษ → ชื่อบริการเป็นอังกฤษ', async () => {
    lang = 'en';
    const { html } = await render();
    expect(html).toContain('Extra services');
    expect(html).toContain('Moving');
  });
});

describe('/services: สมัครพาร์ทเนอร์ + ป้ายยืนยันตัวตน', () => {
  it('ทุกการ์ดมีป้าย "ยืนยันตัวตนแล้ว"', async () => {
    const { html } = await render();
    expect(html.match(/class="svc-ok"/g)).toHaveLength(4);
  });
  it('ปิดรับสมัคร → ไม่มีลิงก์ /services/join', async () => {
    expect((await render()).html).not.toContain('/services/join');
    partners = [];
    const { html } = await render();
    expect(html).not.toContain('/services/join');
    expect(html).toContain('href="/support"');
  });
  it('เปิดรับสมัคร → มีลิงก์ทั้งตอนมีและไม่มีพาร์ทเนอร์', async () => {
    joinOpen = true;
    expect((await render()).html).toContain('href="/services/join"');
    partners = [];
    expect((await render()).html).toContain('href="/services/join"');
  });
});

describe('/services: ชื่อ-นามสกุลผู้ให้บริการ', () => {
  it('แสดงเฉพาะร้านที่มี owner_name (ยินยอมแล้ว)', async () => {
    partners = [{ ...partners[0], owner_name: 'เอก ใจดี' }, { ...partners[1], owner_name: null }];
    const { html } = await render();
    expect(html).toContain('ผู้ให้บริการ: เอก ใจดี');
    expect(html.match(/class="svc-owner"/g)).toHaveLength(1);
  });
});

describe('/services: หมวดที่แอดมินตั้ง (รูป ราคาเริ่มต้น เพิ่ม/ปิดหมวด)', () => {
  it('หมวดใหม่ที่แอดมินเพิ่มแสดงพร้อมรูปและราคาเริ่มต้น', async () => {
    cats = [...DEFAULT_CATEGORIES, { ...DEFAULT_CATEGORIES[0], key: 'aircon', th: 'ล้างแอร์', en: 'A/C cleaning', photo_path: 'services/aircon-1766200000000.jpg', price_from: 500, sort: 40 }];
    partners = [...partners, P(9, 'aircon', 'ล้างแอร์ช่างบอล', ['ราชภัฏ'])];
    const { html, names } = await render({ type: 'aircon' });
    expect(names).toEqual(['ล้างแอร์ช่างบอล']);
    expect(html).toContain('ล้างแอร์');
    expect(html).toContain('services/aircon-1766200000000.jpg');
    expect(html).toContain('ราคาเริ่มต้น 500 บาท');
  });
  it('พาร์ทเนอร์ไม่ตั้งราคา → แสดงราคาเริ่มต้นของหมวดแทน', async () => {
    cats = DEFAULT_CATEGORIES.map((c) => (c.key === 'clean' ? { ...c, price_from: 350 } : c));
    const { html } = await render({ type: 'clean' });
    expect(html).toMatch(/class="svc-cost"><span>ราคาเริ่มต้น<\/span><b>350 บาท<\/b>/);
  });
  it('หมวดที่ปิด (ไม่อยู่ในรายการ) → ไม่แสดงพาร์ทเนอร์หมวดนั้น และ type= หมวดนั้นไม่กรอง', async () => {
    cats = DEFAULT_CATEGORIES.filter((c) => c.key !== 'move');
    expect((await render()).names).toEqual(['แม่บ้านพี่นุ่น', 'ซักอบพับหน้าป้าย']);
    expect((await render({ type: 'move' })).names).toEqual(['แม่บ้านพี่นุ่น', 'ซักอบพับหน้าป้าย']);
  });
});
