import { describe, expect, it } from 'vitest';
import { buildSitemap, homeMeta, NO_INDEX_PATHS, postMeta, siteUrl } from '@/lib/seo';
import type { Post, Room } from '@/lib/db';

const room = (o: Partial<Room>): Room => ({
  id: 1, post_id: 1, room_no: '101', floor: 1, is_air: true, month_price: 3500, term_price: null,
  deposit: 0, extra_cost: 0, ask_price: null, status: 'available', bedrooms: null, ...o,
} as Room);

const post = (o: Partial<Post> = {}): Post => ({
  id: 7, owner_id: 'u', kind: 'rent', area: 'mu', zone: 'ขามเรียง', dorm_name: 'หอสุขใจ', poster_name: 'x',
  map_url: null, distance_text: 'ใกล้ มมส 500 ม.', water_rate: null, elec_rate: null, perk: null, contract_end: null,
  has_document: false, resale_paid: false, status: 'active', created_at: '2026-12-01T00:00:00Z', description: null,
  amenities: [], amenities_no: [], gender: 'mixed', admin_hidden: false, admin_reason: null,
  rooms: [room({ id: 1, month_price: 4000 }), room({ id: 2, month_price: 3200 }), room({ id: 3, month_price: 2500, status: 'rented' })],
  post_photos: [{ path: 'b.webp', sort: 2 }, { path: 'a.webp', sort: 1 }], reviews: [],
  ...o,
} as unknown as Post);

describe('siteUrl', () => {
  it('ใช้โดเมนที่ตั้งเองก่อน และตัด / ท้าย', () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: 'https://horsure.com/', VERCEL_PROJECT_PRODUCTION_URL: 'x.vercel.app' })).toBe('https://horsure.com');
  });
  it('ไม่ตั้ง: ใช้โดเมน production ของ Vercel', () => {
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'horpak-beta.vercel.app' })).toBe('https://horpak-beta.vercel.app');
  });
  it('ไม่มีอะไรเลย: ใช้โดเมนเดิม', () => {
    expect(siteUrl({})).toBe('https://horsure.com');
  });
});

describe('buildSitemap', () => {
  const base = 'https://ex.com';
  const map = buildSitemap(base, [
    { id: 1, created_at: '2026-12-01T00:00:00Z', status: 'active', admin_hidden: false },
    { id: 2, created_at: '2026-12-02T00:00:00Z', status: 'closed' as Post['status'], admin_hidden: false },
    { id: 3, created_at: '2026-12-03T00:00:00Z', status: 'active', admin_hidden: true },
    { id: 4, created_at: '2026-12-04T00:00:00Z', status: 'active', admin_hidden: false },
  ]);
  const urls = map.map((m) => m.url);
  it('มีหน้าแรกและหน้าสาธารณะ', () => {
    expect(urls).toContain('https://ex.com');
    expect(urls).toContain('https://ex.com/services');
  });
  it('มีเฉพาะประกาศที่เปิดอยู่และไม่ถูกซ่อน เรียงใหม่ก่อน', () => {
    expect(urls.filter((u) => u.includes('/p/'))).toEqual(['https://ex.com/p/4', 'https://ex.com/p/1']);
  });
  it('ไม่มีหน้านโยบายและเงื่อนไข (ตั้ง noindex ไว้)', () => {
    expect(urls).not.toContain('https://ex.com/privacy');
    expect(urls).not.toContain('https://ex.com/terms');
  });
  it('ไม่มีหน้าส่วนตัวหรือหลังบ้าน', () => {
    for (const u of urls) for (const path of NO_INDEX_PATHS) expect(u.startsWith(`${base}${path}`)).toBe(false);
  });
});

describe('postMeta', () => {
  it('ชื่อมีชื่อหอ ประเภท โซน และราคาเริ่มต้นของห้องที่ว่าง', () => {
    const m = postMeta(post(), 'th');
    expect(m.title).toBe('หอสุขใจ · หอให้เช่า ขามเรียง · เริ่ม ฿3,200/เดือน | HorSure มหาสารคาม');
    expect(m.description).toContain('ว่าง 2 ห้อง');
    expect(m.description).toContain('ใกล้ มมส 500 ม.');
  });
  it('ใช้รูปที่เรียงลำดับแรกเป็นรูปปก', () => {
    expect(postMeta(post(), 'th').image).toMatch(/room-photos\/a\.webp$/);
  });
  it('ไม่มีรูป: ใช้รูปหน้าแรก', () => {
    expect(postMeta(post({ post_photos: [] }), 'th').image).toBe('/hero.jpg');
  });
  it('ภาษาอังกฤษ', () => {
    const m = postMeta(post(), 'en');
    expect(m.title).toContain('Dorm for rent');
    expect(m.title).toContain('from ฿3,200/mo');
  });
  it('ขายต่อสัญญาแสดงราคาขาย ไม่ใช่ต่อเดือน', () => {
    const m = postMeta(post({ kind: 'resale', rooms: [room({ ask_price: 9000 })] }), 'th');
    expect(m.title).toContain('ราคา ฿9,000');
    expect(m.title).not.toContain('/เดือน');
  });
  it('คำอธิบายยาวถูกตัดไม่เกิน 180 ตัวอักษร', () => {
    const m = postMeta(post({ description: 'ก'.repeat(500) }), 'th');
    expect(m.description.length).toBeLessThanOrEqual(180);
    expect(m.description.endsWith('…')).toBe(true);
  });
  it('ประกาศที่ซ่อนหรือปิด: ไม่ให้ขึ้นผลค้นหา', () => {
    expect(postMeta(post({ admin_hidden: true }), 'th').indexable).toBe(false);
    expect(postMeta(post({ status: 'closed' as Post['status'] }), 'th').indexable).toBe(false);
    expect(postMeta(post(), 'th').indexable).toBe(true);
  });
});

describe('homeMeta', () => {
  it('บอกชื่อเว็บและว่าเว็บทำอะไร', () => {
    const m = homeMeta('th');
    expect(m.title).toContain('หอชัวร์ (HorSure)');
    expect(m.description).toContain('หาหอพักและบ้านเช่า');
    expect(homeMeta('en').title).toContain('HorSure');
  });
});
