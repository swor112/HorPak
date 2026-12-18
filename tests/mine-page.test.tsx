// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import type { RequestRow, Room, Settings } from '@/lib/db';

/* ---------- ของปลอม: ไม่ยิงฐานข้อมูล ไม่อ่านคุกกี้ ---------- */
let lang: 'th' | 'en' = 'th';
let reqRows: unknown[] = [];
let pays: { id: number; request_id: number; status: string }[] = [];
let contactRes: unknown[] | null = null;
const rpcCalls: { fn: string; args: unknown }[] = [];
const settings = { booking_rate: 0.03, booking_pay_min: 30, reserve_hold_h: 48, max_active_requests: 3 } as Settings;

/** query builder ปลอม: ต่อ method ได้ทุกตัว แล้ว await ได้ข้อมูลตามตาราง */
const builder = (table: string) => {
  const data = table === 'requests' ? reqRows : table === 'app_settings' ? settings : table === 'payments' ? pays : null;
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'in', 'single']) b[m] = () => b;
  b.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok, bad);
  return b;
};
const fakeSb = {
  from: builder,
  rpc(fn: string, args?: unknown) {
    rpcCalls.push({ fn, args });
    if (fn === 'get_request_contact') return Promise.resolve({ data: contactRes, error: null });
    return Promise.resolve({ data: null, error: null });
  },
  auth: { getUser: () => Promise.resolve({ data: { user: null } }) },
};

vi.mock('@/lib/supabase/server', () => ({ getMe: async () => ({ sb: fakeSb, user: { id: 'u-1' }, profile: null, aal: null }) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => fakeSb }));
vi.mock('@/lib/refresh-cache', () => ({ refreshListings: () => Promise.resolve(), refreshAll: () => Promise.resolve() }));
vi.mock('@/lib/i18n-server', async () => {
  const { tr } = await import('@/lib/i18n');
  return { getT: async () => ({ lang, t: tr(lang) }) };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => '/mine',
  redirect: (u: string) => { throw new Error(`redirect ${u}`); },
}));
vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: ({ scroll: _s, prefetch: _p, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { scroll?: boolean; prefetch?: boolean }) => React.createElement('a', p) };
});

import MinePage from '@/app/(site)/mine/page';
import RequestBox from '@/app/(site)/p/[id]/RequestBox';
import { LangProvider } from '@/components/site/LangProvider';

/* ---------- ข้อมูลตัวอย่าง ---------- */
const room = (o: Partial<Room> = {}): Room => ({
  id: 100, post_id: 10, room_no: '204', floor: 2, is_air: true, month_price: 3000, term_price: null,
  deposit: 3000, extra_cost: 0, ask_price: null, status: 'reserved', bedrooms: null, ...o,
});
const req = (o: Partial<RequestRow> = {}): RequestRow => ({
  id: 1, room_id: 100, student_id: 'u-1', nickname: 'มายด์', move_month: null, budget: null, status: 'open',
  owner_deadline: null, student_deadline: null, expire_reason: null, cancel_reason: null, discount_code: 'HS148A9',
  created_at: '2026-12-18T03:00:00.000Z', owner_fee: null, student_fee: 90, ...o,
});
type Post3 = { id: number; kind: 'rent' | 'house' | 'resale'; dorm_name: string };
const row = (r: RequestRow, rm: Room | null, post: Post3 | null) => ({ ...r, rooms: rm && { ...rm, posts: post } });

const renderMine = async () => {
  const el = await MinePage();
  const html = renderToStaticMarkup(<LangProvider lang={lang}>{el}</LangProvider>);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cards = [...doc.querySelectorAll('.ord')];
  const links = (c: Element) => [...c.querySelectorAll('a')].map((a) => ({ text: a.textContent?.trim() ?? '', href: a.getAttribute('href') ?? '' }));
  return { html, doc, cards, links };
};

beforeEach(() => {
  lang = 'th'; reqRows = []; pays = []; contactRes = null; rpcCalls.length = 0;
});

/* ====================================================================== */
describe('หน้า /mine: ปุ่ม "ดูโพสต์" แยกจาก "ดูเบอร์และ LINE เจ้าของโพสต์"', () => {
  it('ติดจองแล้ว (open): มีทั้งปุ่มดูเบอร์/LINE (ไป #book) และปุ่มดูโพสต์ (ไปหน้าโพสต์) เป็นคนละปุ่ม', async () => {
    reqRows = [row(req({ id: 1, status: 'open' }), room({ id: 100 }), { id: 10, kind: 'rent', dorm_name: 'หอบ้านสวน' })];
    pays = [{ id: 77, request_id: 1, status: 'approved' }];
    const { cards, links } = await renderMine();
    expect(cards).toHaveLength(1);
    const l = links(cards[0]);
    const phone = l.filter((x) => x.text === 'ดูเบอร์และ LINE เจ้าของโพสต์');
    const view = l.filter((x) => x.text === 'ดูโพสต์');
    expect(phone).toEqual([{ text: 'ดูเบอร์และ LINE เจ้าของโพสต์', href: '/p/10?room=100#book' }]);
    expect(view).toEqual([{ text: 'ดูโพสต์', href: '/p/10?room=100' }]);
    expect(l.find((x) => x.text.includes('ขอคืนเงิน'))?.href).toBe('/support?pay=77#refund');
    // ปุ่มทั้งหมดอยู่ในแถว flex-wrap → จอแคบขึ้นบรรทัดใหม่ ไม่ล้นจอ
    const bar = cards[0].querySelector('a.btn')?.parentElement as HTMLElement;
    expect(bar.style.flexWrap).toBe('wrap');
  });

  it('ยังไม่ชำระ (stpay): ไม่มีปุ่มดูเบอร์/LINE แต่ยังมีปุ่มดูโพสต์', async () => {
    reqRows = [row(req({ id: 2, room_id: 200, status: 'stpay', discount_code: null, student_fee: 135, student_deadline: new Date(Date.now() + 20 * 60_000).toISOString() }),
      room({ id: 200, post_id: 20, deposit: 4500, month_price: 4500, status: 'available' }), { id: 20, kind: 'house', dorm_name: 'บ้านเช่า A' })];
    const { cards, links } = await renderMine();
    const l = links(cards[0]);
    expect(l.some((x) => x.text.includes('LINE'))).toBe(false);
    expect(l.filter((x) => x.text === 'ดูโพสต์')).toEqual([{ text: 'ดูโพสต์', href: '/p/20?room=200' }]);
  });

  it('หมดเวลา/ยกเลิก: มีแค่ปุ่มดูโพสต์ ไม่มีคำว่า "ดูห้อง" แบบเดิมแล้ว', async () => {
    reqRows = [
      row(req({ id: 3, room_id: 300, status: 'expired', expire_reason: 'student', discount_code: null }), room({ id: 300 }), { id: 30, kind: 'rent', dorm_name: 'หอ C' }),
      row(req({ id: 4, room_id: 400, status: 'cancelled', cancel_reason: 'เปลี่ยนใจ', discount_code: null }), room({ id: 400 }), { id: 40, kind: 'resale', dorm_name: 'ขายต่อ D' }),
    ];
    const { cards, links, html } = await renderMine();
    expect(cards).toHaveLength(2);
    for (const c of cards) expect(links(c).map((x) => x.text)).toEqual(['ดูโพสต์']);
    expect(html).not.toContain('>ดูห้อง<');
    expect(html).not.toContain('>ดูบ้าน<');
  });

  it('ภาษาอังกฤษ: ปุ่ม "View post" และ "Poster phone & LINE"', async () => {
    lang = 'en';
    reqRows = [row(req({ id: 5, room_id: 500, status: 'open' }), room({ id: 500 }), { id: 50, kind: 'rent', dorm_name: 'Dorm E' })];
    const { cards, links } = await renderMine();
    const t = links(cards[0]).map((x) => x.text);
    expect(t).toContain('View post');
    expect(t).toContain('Poster phone & LINE');
  });
});

describe('หน้า /mine: การจองที่ประกาศถูกปิด/ลบ (rooms หรือ posts เป็น null) ไม่ทำหน้าพัง', () => {
  it('rooms = null + เคยชำระ → แสดง "ประกาศนี้ปิดหรือถูกลบแล้ว" มีปุ่มขอคืนเงิน ไม่มีลิงก์ไปโพสต์', async () => {
    reqRows = [row(req({ id: 6, status: 'open' }), null, null)];
    pays = [{ id: 88, request_id: 6, status: 'approved' }];
    const { cards, links } = await renderMine();
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('ประกาศนี้ปิดหรือถูกลบแล้ว');
    expect(cards[0].textContent).toContain('ค่าจอง 90 บาท');
    const l = links(cards[0]);
    expect(l).toEqual([{ text: 'ขอคืนเงิน / แจ้งปัญหา', href: '/support?pay=88#refund' }]);
    expect(l.some((x) => x.href.startsWith('/p/'))).toBe(false);
  });

  it('rooms มีแต่ posts = null + ไม่เคยชำระ → ไม่มีปุ่มเลย ไม่พัง', async () => {
    reqRows = [row(req({ id: 7, status: 'expired', discount_code: null, student_fee: null }), room({ id: 700 }), null)];
    const { cards, links } = await renderMine();
    expect(cards[0].textContent).toContain('ประกาศนี้ปิดหรือถูกลบแล้ว');
    expect(links(cards[0])).toEqual([]);
  });

  it('ปนกัน: ประกาศที่ถูกลบไม่ทำให้รายการอื่นหาย', async () => {
    reqRows = [
      row(req({ id: 8, status: 'open' }), null, null),
      row(req({ id: 9, room_id: 900, status: 'open' }), room({ id: 900 }), { id: 90, kind: 'rent', dorm_name: 'หอ F' }),
    ];
    const { cards, links } = await renderMine();
    expect(cards).toHaveLength(2);
    expect(links(cards[1]).find((x) => x.text === 'ดูโพสต์')?.href).toBe('/p/90?room=900');
  });
});

/* ====================================================================== */
describe('RequestBox (/p/[id]) ติดจองแล้ว: ไม่มีกล่องสีส้ม "ชื่อบัญชีปลายทางต้องเป็น…"', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

  const props = (o: Partial<Parameters<typeof RequestBox>[0]> = {}): Parameters<typeof RequestBox>[0] => ({
    loggedIn: true, isOwner: false, banned: false, postId: 10, roomId: 100, roomNo: '204', resale: false, house: false,
    roomAvailable: false, locked: false, roomStatus: 'reserved', holdH: 48, myReq: req(), activeCount: 0, maxReq: 3,
    fee: 90, ratePct: 3, deposit: 3000, payMin: 30, uid: 'u-1', pendingSlip: false, paidId: 77, others: [], againAt: null, ...o,
  });
  const mount = async (p: Parameters<typeof RequestBox>[0]) => {
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    await act(async () => { root!.render(<LangProvider lang={lang}><RequestBox {...p} /></LangProvider>); });
    for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };

  for (const kind of ['rent', 'house', 'resale'] as const) {
    it(`${kind}: โหลดข้อมูลติดต่อแล้ว เห็นเบอร์/LINE แต่ไม่มี .alert และไม่มีข้อความชื่อบัญชีปลายทาง`, async () => {
      contactRes = [{ name: 'สมพร ใจดี', phone: '0811111111', line_id: 'baansuan', discount_code: 'HS148A9' }];
      await mount(props({ resale: kind === 'resale', house: kind === 'house' }));
      expect(rpcCalls.find((c) => c.fn === 'get_request_contact')?.args).toEqual({ p_id: 1 });
      const txt = host!.textContent ?? '';
      expect(txt).toContain('0811111111');
      expect(txt).toContain('baansuan');
      expect(host!.querySelector('.alert')).toBeNull();
      expect(txt).not.toContain('ชื่อบัญชีปลายทาง');
      expect(txt).not.toContain('ถ้าไม่ตรงอย่าเพิ่งโอน');
    });
  }

  it('ภาษาอังกฤษ: ไม่มี "receiving account name must be"', async () => {
    lang = 'en';
    contactRes = [{ name: 'Somporn', phone: '0811111111', line_id: 'baansuan', discount_code: 'HS148A9' }];
    await mount(props());
    expect(host!.textContent).not.toContain('receiving account name');
    expect(host!.querySelector('.alert')).toBeNull();
  });
});

describe('RequestBox: ข้อความฐานค่าจองตรงกับประเภทประกาศ', () => {
  const html = (o: { resale?: boolean; house?: boolean; deposit?: number }) => renderToStaticMarkup(
    <LangProvider lang="th"><RequestBox loggedIn isOwner={false} banned={false} postId={10} roomId={100} roomNo="204" resale={!!o.resale} house={!!o.house}
      roomAvailable locked={false} roomStatus="available" holdH={48} myReq={null} activeCount={0} maxReq={3} fee={90} ratePct={3} deposit={o.deposit ?? 3000} payMin={30}
      uid="u-1" pendingSlip={false} others={[]} againAt={null} /></LangProvider>);
  it('หอ = "3% ของเงินประกัน" · บ้าน = "3% ของเงินประกันบ้าน" · ขายต่อ = "3% ของราคาขายต่อสัญญา"', () => {
    expect(html({})).toContain('3% ของเงินประกัน = ');
    expect(html({ house: true })).toContain('3% ของเงินประกันบ้าน = ');
    expect(html({ resale: true })).toContain('3% ของราคาขายต่อสัญญา = ');
    for (const h of [html({}), html({ house: true }), html({ resale: true })]) {
      expect(h).not.toContain('เดือนแรก');
      expect(h).not.toContain('มูลค่าสัญญา');
    }
  });

  it('deposit = 0: หอ = "3% ของค่าห้อง/เดือน" · บ้าน = "3% ของค่าเช่า/เดือน" · ขายต่อยังเป็นราคาขายต่อสัญญา', () => {
    const rent = html({ deposit: 0 }); const house = html({ house: true, deposit: 0 });
    expect(rent).toContain('3% ของค่าห้อง/เดือน = ');
    expect(rent).not.toContain('ของเงินประกัน');
    expect(house).toContain('3% ของค่าเช่า/เดือน = ');
    expect(house).not.toContain('ของเงินประกันบ้าน');
    expect(html({ resale: true, deposit: 0 })).toContain('3% ของราคาขายต่อสัญญา = ');
  });
});

/* ====================================================================== */
describe('หน้า /mine: หน้าชำระ (stpay) ใช้อัตราจริงและ deposit ของห้อง', () => {
  const stpay = (rm: Partial<Room>, kind: Post3['kind'] = 'rent') => row(req({ id: 11, room_id: 110, status: 'stpay', discount_code: null, student_fee: 120,
    student_deadline: new Date(Date.now() + 20 * 60_000).toISOString() }), room({ id: 110, status: 'available', ...rm }), { id: 111, kind, dorm_name: 'หอ G' });

  it('อัตราไม่ตายตัว: booking_rate 5% → แสดง "5% ของเงินประกัน"', async () => {
    const old = settings.booking_rate; settings.booking_rate = 0.05;
    try {
      reqRows = [stpay({ deposit: 2400 })];
      const { cards } = await renderMine();
      expect(cards[0].textContent).toContain('5% ของเงินประกัน ·');
      expect(cards[0].textContent).not.toContain('3% ของ');
    } finally { settings.booking_rate = old; }
  });

  it('deposit = 0: หอ "ของค่าห้อง/เดือน" · บ้าน "ของค่าเช่า/เดือน"', async () => {
    reqRows = [stpay({ deposit: 0, month_price: 4000 })];
    let { cards } = await renderMine();
    expect(cards[0].textContent).toContain('3% ของค่าห้อง/เดือน ·');
    expect(cards[0].textContent).not.toContain('ของเงินประกัน ·');
    reqRows = [stpay({ deposit: 0, month_price: 4000 }, 'house')];
    ({ cards } = await renderMine());
    expect(cards[0].textContent).toContain('3% ของค่าเช่า/เดือน ·');
  });
});

describe('หน้า /mine: ป้ายของการจองที่ประกาศปิด/ลบแล้ว ไม่บอกให้กดปุ่มที่ไม่มี', () => {
  it('open + ประกาศหาย: ไม่มีข้อความ "กด ดูเบอร์และ LINE" แต่ยังบอกว่าติดจอง', async () => {
    reqRows = [row(req({ id: 12, status: 'open' }), null, null)];
    const { cards } = await renderMine();
    const txt = cards[0].textContent ?? '';
    expect(txt).not.toContain('ดูเบอร์และ LINE');
    expect(txt).toContain('ติดจอง');
  });

  it('stpay + ประกาศหาย: ไม่มีหน้า QR มีลิงก์ "แจ้งทีมงาน" ไป /support และไม่บอกให้ชำระ', async () => {
    reqRows = [row(req({ id: 13, status: 'stpay', discount_code: null, student_fee: 90, student_deadline: new Date(Date.now() + 20 * 60_000).toISOString() }), null, null)];
    const { cards, links } = await renderMine();
    expect(cards[0].querySelector('.paybox')).toBeNull();
    expect(links(cards[0])).toContainEqual({ text: 'แจ้งทีมงาน', href: '/support' });
    expect(cards[0].textContent).not.toContain('ชำระค่าจองภายใน');
  });
});
