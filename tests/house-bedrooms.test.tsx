// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Post, Room, Settings } from '@/lib/db';

/* ---------- ของปลอม: หน้าแรกอ่านจากแคชฝั่งเซิร์ฟเวอร์ ไม่ยิงฐานข้อมูล ไม่อ่านคุกกี้ ---------- */
let posts: Post[] = [];
let lang: 'th' | 'en' = 'th';

vi.mock('@/lib/public-cache', () => ({
  getActivePosts: () => Promise.resolve(posts),
  getUserRatings: () => Promise.resolve({}),
  getLockedRoomIds: () => Promise.resolve([] as number[]),
  getAmenityRows: () => Promise.resolve([]),
  getThemeCached: () => Promise.resolve(null),
}));
vi.mock('@/lib/supabase/server', () => ({ getMe: async () => ({ sb: {}, user: null, profile: null, aal: null }) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('@/lib/i18n-server', async () => {
  const { tr } = await import('@/lib/i18n');
  return { getT: async () => ({ lang, t: tr(lang) }) };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => '/' }));
vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: ({ scroll: _s, prefetch: _p, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { scroll?: boolean; prefetch?: boolean }) => React.createElement('a', p) };
});

import Home from '@/app/(site)/page';
import PostCard from '@/components/site/PostCard';
import { LangProvider } from '@/components/site/LangProvider';
import { bedRange, bookingBase, bookingFee } from '@/lib/db';
import { bookingFee as feeOf } from '@/lib/fees';
import { blankRoom, roomToRow, roomsMissing } from '@/components/site/RoomRows';

/* ---------- ข้อมูลตัวอย่าง ---------- */
let rid = 1;
const R = (o: Partial<Room> = {}): Room => ({
  id: rid++, post_id: 0, room_no: `H${rid}`, floor: 1, is_air: true, month_price: 6000, term_price: null,
  deposit: 12000, extra_cost: 0, ask_price: null, status: 'available', bedrooms: null, ...o,
});
const P = (id: number, kind: Post['kind'], name: string, rooms: Room[], o: Partial<Post> = {}): Post => ({
  id, owner_id: 'o1', kind, area: 'mu', zone: 'ท่าขอนยาง', dorm_name: name, poster_name: 'ป้าแดง', map_url: null,
  distance_text: null, water_rate: 18, elec_rate: 8, perk: null, contract_end: null, has_document: false, resale_paid: false,
  status: 'active', created_at: new Date(2026, 11, 1, 12, 0, 0, 0 + id).toISOString(), description: null, amenities: [], amenities_no: [],
  gender: 'mixed', admin_hidden: false, admin_reason: null, rooms: rooms.map((r) => ({ ...r, post_id: id })), post_photos: [], ...o,
});
const S = (rate = 0.03) => ({ booking_rate: rate }) as Settings;

const render = async (q: Record<string, string>) => {
  const el = await Home({ searchParams: Promise.resolve(q) });
  const html = renderToStaticMarkup(<LangProvider lang={lang}>{el}</LangProvider>);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return { html, doc, names: [...doc.querySelectorAll('.list .item h3')].map((h) => h.textContent).sort() };
};

beforeEach(() => {
  lang = 'th'; rid = 1;
  posts = [
    P(1, 'house', 'บ้าน1นอน', [R({ bedrooms: 1 })]),
    P(2, 'house', 'บ้าน2นอน', [R({ bedrooms: 2 })]),
    P(3, 'house', 'บ้าน3นอน', [R({ bedrooms: 3 })]),
    P(4, 'house', 'บ้าน4นอน', [R({ bedrooms: 4 })]),
    P(5, 'house', 'บ้าน7นอน', [R({ bedrooms: 7 })]),
    P(6, 'house', 'บ้านเก่าไม่ระบุ', [R({ bedrooms: null })]),
    P(7, 'house', 'บ้านหลายหลัง', [R({ bedrooms: 2 }), R({ bedrooms: 5 })]),
    P(8, 'rent', 'หอหญิง', [R({ month_price: 3000, deposit: 3000 })], { gender: 'female' }),
    P(9, 'rent', 'หอชาย', [R({ month_price: 2800, deposit: 3000 })], { gender: 'male' }),
  ];
});

/* ====================================================================== */
describe('ค่าจอง: lib/db.ts bookingBase / bookingFee (ใช้จริงในหน้า /p/[id])', () => {
  it('หอให้เช่า = 3% ของเงินประกันอย่างเดียว ไม่รวมค่าห้อง: ประกัน 6,000 (ค่าห้อง 3,000) → 180', () => {
    const r = R({ month_price: 3000, deposit: 6000 });
    expect(bookingBase({ kind: 'rent' }, r)).toBe(6000);
    expect(bookingFee(S(), { kind: 'rent' }, r)).toBe(180);
  });
  it('บ้านเช่า = 3% ของเงินประกันอย่างเดียว ไม่รวมค่าเช่า: ประกัน 16,000 → 480', () => {
    const r = R({ month_price: 8000, deposit: 16000 });
    expect(bookingBase({ kind: 'house' }, r)).toBe(16000);
    expect(bookingFee(S(), { kind: 'house' }, r)).toBe(480);
  });
  it('บ้านเช่าไม่มีประกัน (0) → ไม่เอาค่าเช่ามาคิด ได้ขั้นต่ำ 1 บาท (ฟอร์มบังคับประกัน > 0)', () => {
    expect(bookingFee(S(), { kind: 'house' }, R({ month_price: 5500, deposit: 0 }))).toBe(1);
  });
  it('ขายต่อสัญญา = มูลค่าสัญญา ไม่รวมประกัน · ไม่มีมูลค่าสัญญาใช้ค่าห้อง', () => {
    expect(bookingFee(S(), { kind: 'resale' }, R({ month_price: 2900, deposit: 5000, ask_price: 9000 }))).toBe(270);
    expect(bookingFee(S(), { kind: 'resale' }, R({ month_price: 2900, deposit: 5000, ask_price: null }))).toBe(87);
  });
  it('ปัดครึ่งขึ้น: ฐาน 150 → 4.5 → 5 · ฐาน 149 → 4.47 → 4 · ฐานบ้าน ประกัน 150 → 5', () => {
    expect(bookingFee(S(), { kind: 'rent' }, R({ month_price: 3000, deposit: 150 }))).toBe(5);
    expect(bookingFee(S(), { kind: 'rent' }, R({ month_price: 3000, deposit: 149 }))).toBe(4);
    expect(bookingFee(S(), { kind: 'house' }, R({ month_price: 50, deposit: 150 }))).toBe(5);
  });
  it('ขั้นต่ำ 1 บาท: บ้าน 10 + ประกัน 0 → 1 · ฐาน 0 → 1', () => {
    expect(bookingFee(S(), { kind: 'house' }, R({ month_price: 10, deposit: 0 }))).toBe(1);
    expect(bookingFee(S(), { kind: 'house' }, R({ month_price: 0, deposit: 0 }))).toBe(1);
  });
  it('ยอดใหญ่สุดของฟอร์ม: ประกัน 1,000,000 → 30,000', () => {
    expect(bookingFee(S(), { kind: 'house' }, R({ month_price: 1_000_000, deposit: 1_000_000 }))).toBe(30000);
  });
  it('ใช้อัตราที่แอดมินตั้ง: 5% ของประกัน 3,000 → 150 (ตรงกับ rules_test [72])', () => {
    expect(bookingFee(S(0.05), { kind: 'house' }, R({ month_price: 4500, deposit: 3000 }))).toBe(150);
  });
  it('lib/db.ts กับ lib/fees.ts ให้ผลเท่ากันทุกประเภท (กันสองที่คิดไม่ตรงกัน)', () => {
    const cases: [Post['kind'], number, number, number | null][] = [
      ['rent', 3000, 6000, null], ['rent', 149, 0, null], ['house', 8000, 16000, null], ['house', 4500, 3000, null],
      ['house', 10, 0, null], ['house', 33333, 1, null], ['resale', 2900, 5000, 9000], ['resale', 2900, 5000, null],
    ];
    for (const rate of [0.03, 0.05, 0.025]) {
      for (const [kind, month, deposit, ask] of cases) {
        const a = bookingFee(S(rate), { kind }, R({ month_price: month, deposit, ask_price: ask }));
        const b = feeOf({ kind, month, deposit, ask }, rate);
        expect([kind, month, deposit, ask, rate, a]).toEqual([kind, month, deposit, ask, rate, b]);
      }
    }
  });
});

describe('bedRange: ช่วงจำนวนห้องนอนบนการ์ด', () => {
  it('ไม่มีหลังไหนระบุ / ว่าง → null', () => {
    expect(bedRange([])).toBeNull();
    expect(bedRange([{ bedrooms: null }, { bedrooms: null }])).toBeNull();
  });
  it('ข้ามหลังที่ยังไม่ระบุ และค่าผิดรูป (0, ติดลบ)', () => {
    expect(bedRange([{ bedrooms: null }, { bedrooms: 3 }])).toEqual({ lo: 3, hi: 3 });
    expect(bedRange([{ bedrooms: 0 }, { bedrooms: -2 }, { bedrooms: 2 }, { bedrooms: 5 }])).toEqual({ lo: 2, hi: 5 });
  });
});

describe('RoomRows: ช่องจำนวนห้องนอน', () => {
  const room = (o: Partial<ReturnType<typeof blankRoom>> = {}) => ({ ...blankRoom(), room_no: '12/3', month_price: '6000', deposit: '12000', ...o });
  it('บ้านเช่าที่ยังไม่เลือกห้องนอน → ขาด "หลังที่ 1 (จำนวนห้องนอน)" · อังกฤษ house 1 (bedrooms)', () => {
    expect(roomsMissing([room()], false, 'th', true)).toContain('หลังที่ 1 (จำนวนห้องนอน)');
    expect(roomsMissing([room()], false, 'en', true)).toContain('house 1 (bedrooms)');
  });
  it('บ้านเช่าเลือก 1 หรือ 20 → ไม่ขาด · ค่าผิด (0, "abc") → ขาด', () => {
    expect(roomsMissing([room({ bedrooms: '1' })], false, 'th', true)).toEqual([]);
    expect(roomsMissing([room({ bedrooms: '20' })], false, 'th', true)).toEqual([]);
    expect(roomsMissing([room({ bedrooms: '0' })], false, 'th', true)).toHaveLength(1);
    expect(roomsMissing([room({ bedrooms: 'abc' })], false, 'th', true)).toHaveLength(1);
  });
  it('บ้านเช่าและหอต้องมีเงินประกัน > 0 (ค่าจองคิดจากเงินประกัน) · ขายต่อไม่บังคับที่ฟอร์ม', () => {
    expect(roomsMissing([room({ bedrooms: '3', deposit: '0' })], false, 'th', true)).toEqual(['หลังที่ 1 (เงินประกันต้องมากกว่า 0 เพราะค่าจองคิดจากเงินประกัน)']);
    expect(roomsMissing([room({ bedrooms: '3', deposit: '0' })], false, 'en', true)).toEqual(['house 1 (deposit must be above 0: the booking fee is based on it)']);
    expect(roomsMissing([room({ deposit: '0' })], false, 'th')).toEqual(['ห้องที่ 1 (ค่าประกันต้องมากกว่า 0 เพราะค่าจองคิดจากค่าประกัน)']);
    expect(roomsMissing([room({ deposit: '0', ask_price: '9000' })], true, 'th')).toEqual([]);
  });
  it('หอ/ขายต่อไม่บังคับห้องนอน', () => {
    expect(roomsMissing([room()], false, 'th')).toEqual([]);
    expect(roomsMissing([room({ ask_price: '9000' })], true, 'th')).toEqual([]);
  });
  it('roomToRow: บ้าน → bedrooms เป็นตัวเลข · หอ/ขายต่อ → null แม้ฟอร์มมีค่าค้าง', () => {
    expect(roomToRow(room({ bedrooms: '3' }), false, true).bedrooms).toBe(3);
    expect(roomToRow(room({ bedrooms: '' }), false, true).bedrooms).toBeNull();
    expect(roomToRow(room({ bedrooms: '3' }), false).bedrooms).toBeNull();
    expect(roomToRow(room({ bedrooms: '3', ask_price: '9000' }), true).bedrooms).toBeNull();
  });
});

describe('PostCard: แสดงจำนวนห้องนอนของบ้านเช่า', () => {
  const card = (p: Post, l: 'th' | 'en' = 'th') =>
    renderToStaticMarkup(<LangProvider lang={l}><PostCard p={p} rooms={p.rooms} lockedSet={new Set()} liked={false} uid={null} lang={l} /></LangProvider>);
  it('หลังเดียว 3 ห้องนอน → "3 ห้องนอน" · อังกฤษ "3 bedrooms" · 1 ห้อง → "1 bedroom"', () => {
    expect(card(P(1, 'house', 'A', [R({ bedrooms: 3 })]))).toContain('3 ห้องนอน');
    expect(card(P(1, 'house', 'A', [R({ bedrooms: 3 })]), 'en')).toContain('3 bedrooms');
    const one = card(P(1, 'house', 'A', [R({ bedrooms: 1 })]), 'en');
    expect(one).toContain('1 bedroom');
    expect(one).not.toContain('1 bedrooms');
  });
  it('หลายหลัง → ช่วง "2–5 ห้องนอน" (ข้ามหลังที่ยังไม่ระบุ)', () => {
    expect(card(P(1, 'house', 'A', [R({ bedrooms: 5 }), R({ bedrooms: null }), R({ bedrooms: 2 })]))).toContain('2–5 ห้องนอน');
  });
  it('บ้านเก่าที่ยังไม่มีข้อมูลห้องนอน (null) → ไม่แสดง ไม่ขึ้น "null"/"0"', () => {
    const out = card(P(1, 'house', 'A', [R({ bedrooms: null })]));
    expect(out).not.toContain('ห้องนอน');
    expect(out).not.toContain('null');
  });
  it('หอให้เช่าไม่แสดงห้องนอน แม้ข้อมูลมีค่า', () => {
    expect(card(P(1, 'rent', 'A', [R({ bedrooms: 2 })]))).not.toContain('ห้องนอน');
  });
});

describe('หน้าแรก: ตัวกรองจำนวนห้องนอน (bed) ในแท็บบ้านเช่า', () => {
  it('kind=house ไม่มี bed → บ้านทุกหลัง (รวมบ้านที่ยังไม่ระบุห้องนอน) ไม่มีหอ', async () => {
    expect((await render({ kind: 'house' })).names).toEqual(
      ['บ้าน1นอน', 'บ้าน2นอน', 'บ้าน3นอน', 'บ้าน4นอน', 'บ้าน7นอน', 'บ้านเก่าไม่ระบุ', 'บ้านหลายหลัง'].sort());
  });
  it('bed=1 / 2 / 3 → ตรงตัวพอดี (2 ไม่ติดบ้าน 3 หรือ 4)', async () => {
    expect((await render({ kind: 'house', bed: '1' })).names).toEqual(['บ้าน1นอน']);
    expect((await render({ kind: 'house', bed: '2' })).names).toEqual(['บ้าน2นอน', 'บ้านหลายหลัง'].sort());
    expect((await render({ kind: 'house', bed: '3' })).names).toEqual(['บ้าน3นอน']);
  });
  it('bed=4 → 4 ห้องขึ้นไป (4, 7, หลังที่มี 5)', async () => {
    expect((await render({ kind: 'house', bed: '4' })).names).toEqual(['บ้าน4นอน', 'บ้าน7นอน', 'บ้านหลายหลัง'].sort());
  });
  it('ประกาศหลายหลัง: การ์ดแสดงเฉพาะหลังที่ตรง (bed=2 → "2 ห้องนอน" ไม่ใช่ "2–5")', async () => {
    const { doc } = await render({ kind: 'house', bed: '2' });
    const multi = [...doc.querySelectorAll('.list .item')].find((x) => x.querySelector('h3')?.textContent === 'บ้านหลายหลัง')!;
    expect(multi.textContent).toContain('2 ห้องนอน');
    expect(multi.textContent).not.toContain('2–5');
  });
  it('บ้านที่ยังไม่ระบุห้องนอน (null) ไม่ติดตัวกรองข้อใดเลย', async () => {
    for (const bed of ['1', '2', '3', '4']) expect((await render({ kind: 'house', bed })).names).not.toContain('บ้านเก่าไม่ระบุ');
  });
  it('ค่า bed แปลก (0, 5, -1, "2abc", "", " 2", emoji) → ไม่กรอง เหมือนไม่ส่ง', async () => {
    const all = (await render({ kind: 'house' })).names;
    for (const bed of ['0', '5', '-1', '2abc', '', ' 2', '🏠', '1.0']) expect((await render({ kind: 'house', bed })).names).toEqual(all);
  });
  it('bed ใช้เฉพาะ kind=house: แท็บทั้งหมด/หอ ใส่ bed=1 แล้วไม่กรอง', async () => {
    expect((await render({ bed: '1' })).names).toEqual(posts.map((p) => p.dorm_name).sort());
    expect((await render({ kind: 'rent', bed: '1' })).names).toEqual(['หอชาย', 'หอหญิง']);
  });
  it('g (ประเภทหอ) ค้างมาในแท็บบ้านเช่า → ไม่กรอง · แท็บหอยังกรอง g ได้ตามเดิม', async () => {
    posts.push(P(10, 'house', 'บ้านรับหญิง', [R({ bedrooms: 2 })], { gender: 'female' }));
    expect((await render({ kind: 'house', g: 'male', bed: '2' })).names).toEqual(['บ้าน2นอน', 'บ้านรับหญิง', 'บ้านหลายหลัง'].sort());
    expect((await render({ kind: 'rent', g: 'female' })).names).toEqual(['หอหญิง']);
  });
  it('ช่องที่ 4: แท็บบ้าน = select name=bed (ตัวเลือก 1–3, 4+) ไม่มี g · แท็บหอ = select name=g ไม่มี bed', async () => {
    const h = (await render({ kind: 'house', bed: '4' })).doc;
    expect(h.querySelector('select[name=g]')).toBeNull();
    const opts = [...h.querySelectorAll('select[name=bed] option')].map((o) => [o.getAttribute('value'), o.textContent]);
    expect(opts).toEqual([['', 'ทั้งหมด'], ['1', '1 ห้องนอน'], ['2', '2 ห้องนอน'], ['3', '3 ห้องนอน'], ['4', '4 ห้องนอนขึ้นไป']]);
    expect(h.querySelector('select[name=bed] option[selected]')?.getAttribute('value')).toBe('4');
    expect(h.querySelector('label[for=sBed]')?.textContent).toBe('จำนวนห้องนอน');
    const r = (await render({ kind: 'rent' })).doc;
    expect(r.querySelector('select[name=bed]')).toBeNull();
    expect(r.querySelector('select[name=g]')).not.toBeNull();
  });
  it('ภาษาอังกฤษ: ป้าย Bedrooms และตัวเลือก 1 bedroom … 4+ bedrooms', async () => {
    lang = 'en';
    const h = (await render({ kind: 'house' })).doc;
    expect(h.querySelector('label[for=sBed]')?.textContent).toBe('Bedrooms');
    expect([...h.querySelectorAll('select[name=bed] option')].map((o) => o.textContent)).toEqual(['All', '1 bedroom', '2 bedrooms', '3 bedrooms', '4+ bedrooms']);
    expect(h.body.textContent).not.toMatch(/ห้องนอน/);
  });
  it('ลิงก์แท็บไม่พาตัวกรองช่องที่ 4 ข้ามแท็บ: จากบ้าน bed=2 ไปหอ ไม่มี bed · จากหอ g=female ไปบ้าน ไม่มี g', async () => {
    const tabs = (d: Document) => Object.fromEntries([...d.querySelectorAll('.sx-tabs a')].map((a) => [new URLSearchParams(a.getAttribute('href')!.slice(2)).get('kind') ?? 'all', new URLSearchParams(a.getAttribute('href')!.slice(2))]));
    const fromHouse = tabs((await render({ kind: 'house', bed: '2', zone: 'ท่าขอนยาง' })).doc);
    expect(fromHouse.rent.get('bed')).toBeNull();
    expect(fromHouse.all.get('bed')).toBeNull();
    expect(fromHouse.house.get('bed')).toBe('2');
    expect(fromHouse.rent.get('zone')).toBe('ท่าขอนยาง');
    const fromRent = tabs((await render({ kind: 'rent', g: 'female' })).doc);
    expect(fromRent.house.get('g')).toBeNull();
    expect(fromRent.resale.get('g')).toBe('female');
  });
  it('bed ไม่มีบ้านที่ตรง → ข้อความ "ไม่เจอห้องที่ตรงเงื่อนไข" (นับเป็นการกรอง)', async () => {
    posts = posts.filter((p) => p.dorm_name !== 'บ้าน3นอน');
    const { names, html } = await render({ kind: 'house', bed: '3' });
    expect(names).toEqual([]);
    expect(html).toContain('ไม่เจอห้องที่ตรงเงื่อนไข');
  });
  it('bed ใช้ร่วมกับงบและแอร์ได้ (ทุกเงื่อนไขต้องตรงในหลังเดียวกัน)', async () => {
    posts.push(P(11, 'house', 'บ้าน2นอนพัดลมถูก', [R({ bedrooms: 2, is_air: false, month_price: 3500 }), R({ bedrooms: 4, is_air: true, month_price: 3500 })]));
    expect((await render({ kind: 'house', bed: '2', ac: 'fan', b: '3000-4000' })).names).toEqual(['บ้าน2นอนพัดลมถูก']);
    expect((await render({ kind: 'house', bed: '4', ac: 'fan' })).names).toEqual([]);
  });
});
