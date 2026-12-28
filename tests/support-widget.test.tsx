// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { pickRows } from './helpers/support-rows';

/* ---------- ของปลอม: ไม่ยิงเครือข่าย ไม่พึ่ง Next router ---------- */
type Row = { id: number; from_admin: boolean; body: string; created_at: string };
type Call = { table: string; ops: [string, ...unknown[]][] };

let pathname = '/';
let search = '';
let user: { id: string } | null = null;
let authErr: Error | null = null; // ระบบบัญชีไม่ตอบ (เน็ตหลุด)
let loadErr: { message: string } | null = null; // อ่านแชทไม่ได้
let rows: Row[] = [];
let rowsBy: Record<string, Row[]> = {}; // ประวัติแยกตามบัญชี (ไม่มี → ใช้ rows)
let adminLast: string | null = null; // created_at ของข้อความทีมงานล่าสุด (คำถามจุดแดง)
let calls: Call[] = [];
let held: { uid: string; go: () => void }[] = []; // ประวัติของ uid ที่ถูก "ค้าง" ไว้ (จำลองเน็ตช้า)
let holdUid: string | null = null;
let coarse = false; // จำลอง matchMedia('(pointer: coarse)')
type AuthCb = (event: string, session: { user: { id: string } } | null) => void;
let authCb: AuthCb | null = null;

const fakeSb = () => ({
  auth: {
    getUser: () => Promise.resolve({ data: { user }, error: authErr }),
    onAuthStateChange: (cb: AuthCb) => { authCb = cb; return { data: { subscription: { unsubscribe() { if (authCb === cb) authCb = null; } } } }; },
  },
  from(table: string) {
    const rec: Call = { table, ops: [] };
    calls.push(rec);
    const b = {
      select: (c: string) => (rec.ops.push(['select', c]), b),
      eq: (k: string, v: unknown) => (rec.ops.push(['eq', k, v]), b),
      order: (k: string, o?: unknown) => (rec.ops.push(['order', k, o]), b),
      limit: (n: number) => (rec.ops.push(['limit', n]), b),
      insert: (v: unknown) => (rec.ops.push(['insert', v]), b),
      then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
        const sel = rec.ops.find((o) => o[0] === 'select')?.[1];
        const uid = rec.ops.find((o) => o[0] === 'eq' && o[1] === 'user_id')?.[2] as string | undefined;
        const out = rec.ops.some((o) => o[0] === 'insert') ? { error: null }
          : sel === 'created_at' ? { data: adminLast ? [{ created_at: adminLast }] : [], error: null }
          : loadErr ? { data: null, error: loadErr }
          : { data: pickRows((uid && rowsBy[uid]) || rows, rec.ops), error: null };
        if (uid && uid === holdUid && sel !== 'created_at' && !rec.ops.some((o) => o[0] === 'insert')) {
          return new Promise((r) => held.push({ uid, go: () => r(out) })).then(res, rej);
        }
        return Promise.resolve(out).then(res, rej);
      },
    };
    return b;
  },
});

vi.mock('@/lib/supabase/client', () => ({ createClient: () => fakeSb() }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useSearchParams: () => new URLSearchParams(search) }));
vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>((p, ref) => React.createElement('a', { ...p, ref })) };
});

import SupportWidget from '@/components/site/SupportWidget';
import { LangProvider } from '@/components/site/LangProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const flush = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const mount = async (path: string) => {
  const [p, q = ''] = path.split('?');
  pathname = p; search = q;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<LangProvider lang="th"><SupportWidget /></LangProvider>); });
  await flush();
};
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const fab = () => $<HTMLButtonElement>('.sw-fab')!;
const openBox = async () => { await act(async () => { fab().click(); }); await flush(); };
const textarea = () => $<HTMLTextAreaElement>('.sw-row textarea')!;
const type = async (v: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  await act(async () => { set.call(textarea(), v); textarea().dispatchEvent(new Event('input', { bubbles: true })); });
};
const key = async (el: EventTarget, init: KeyboardEventInit) => {
  await act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })); });
  await flush();
};
const inserts = () => calls.flatMap((c) => c.ops.filter((o) => o[0] === 'insert').map((o) => ({ table: c.table, v: o[1] })));
const historyLoads = () => calls.filter((c) => c.ops.some((o) => o[0] === 'select' && o[1] === 'id,from_admin,body,created_at,image_path,image_purged_at'));

const emitAuth = async (event: string, u: { id: string } | null) => {
  user = u;
  await act(async () => { authCb!(event, u ? { user: u } : null); });
  await flush();
};
const seen = (uid: string, at: string) => localStorage.setItem('sw_seen', JSON.stringify({ uid, at }));
let vis: DocumentVisibilityState = 'visible';
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
const setVis = (v: DocumentVisibilityState) => { vis = v; };
const showTab = async () => {
  vis = 'visible';
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await flush();
};
/* เปลี่ยนหน้าแบบ client-side: render ซ้ำใน root เดิม (ไม่ remount) ด้วย pathname ใหม่ */
const navigate = async (p: string) => {
  pathname = p;
  await act(async () => { root!.render(<LangProvider lang="th"><SupportWidget /></LangProvider>); });
  await flush();
};

beforeEach(() => {
  pathname = '/'; search = ''; user = null; authErr = null; loadErr = null; rows = []; rowsBy = {}; adminLast = null; calls = []; coarse = false; authCb = null; held = []; holdUid = null; vis = 'visible';
  localStorage.clear();
  window.matchMedia = ((q: string) => ({
    matches: q === '(pointer: coarse)' && coarse, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  host?.remove(); root = null; host = null;
  vi.useRealTimers();
});

describe('ปุ่มแชทลอย: ซ่อนในหน้าที่มีแชทอยู่แล้ว', () => {
  it.each(['/support', '/support/x', '/admin', '/admin/x', '/login', '/login/x', '/login?next=%2Fp%2F22'])('ที่ %s ไม่แสดงปุ่ม', async (p) => {
    await mount(p);
    expect($('.sw-fab')).toBeNull();
  });
  it.each(['/', '/p/22', '/supporter', '/administrator', '/loginx', '/p/login'])('ที่ %s แสดงปุ่ม (ชื่อคล้ายแต่ไม่ใช่หน้าแชท)', async (p) => {
    await mount(p);
    expect($('.sw-fab')).not.toBeNull();
  });
});

describe('ยังไม่ล็อกอิน', () => {
  it('เปิดกล่องแล้วมีปุ่มไปล็อกอิน พากลับมาหน้าเดิม และไม่มีช่องพิมพ์', async () => {
    await mount('/p/22');
    await openBox();
    const a = $<HTMLAnchorElement>('.sw-guest a')!;
    expect(a.getAttribute('href')).toBe('/login?next=%2Fp%2F22');
    expect(new URLSearchParams(a.getAttribute('href')!.split('?')[1]).get('next')).toBe('/p/22');
    expect($('.sw-row textarea')).toBeNull();
    expect(calls.filter((c) => c.table === 'support_messages')).toHaveLength(0);
  });

  it('next รวม query: /p/22?room=21 → decode แล้วได้ /p/22?room=21 ตรงตัว', async () => {
    await mount('/p/22?room=21');
    await openBox();
    const href = $<HTMLAnchorElement>('.sw-guest a')!.getAttribute('href')!;
    expect(href).toBe('/login?next=%2Fp%2F22%3Froom%3D21');
    // query ของหน้าเดิมต้องอยู่ใน next ไม่หลุดเป็นพารามิเตอร์ของ /login
    const qs = new URLSearchParams(href.split('?').slice(1).join('?'));
    expect([...qs.keys()]).toEqual(['next']);
    expect(qs.get('next')).toBe('/p/22?room=21');
  });

  it('next รวม query หลายตัว + ภาษาไทย/อักขระพิเศษ ถอดกลับได้ตรง', async () => {
    await mount('/search?q=%E0%B8%AB%E0%B8%AD+%26a&page=2');
    await openBox();
    const href = $<HTMLAnchorElement>('.sw-guest a')!.getAttribute('href')!;
    const qs = new URLSearchParams(href.slice('/login?'.length));
    expect([...qs.keys()]).toEqual(['next']);
    const next = qs.get('next')!;
    expect(next.startsWith('/search?')).toBe(true);
    const inner = new URLSearchParams(next.split('?')[1]);
    expect(inner.get('q')).toBe('หอ &a');
    expect(inner.get('page')).toBe('2');
  });
});

describe('ล็อกอินแล้ว: โหลดและส่งข้อความ', () => {
  beforeEach(() => { user = { id: 'u-1' }; });

  it('เปิดกล่อง → ดึงประวัติเฉพาะ user_id ของตัวเอง', async () => {
    await mount('/');
    expect(historyLoads()).toHaveLength(0); // ยังไม่เปิด ยังไม่ดึงประวัติ
    await openBox();
    const h = historyLoads();
    expect(h).toHaveLength(1);
    expect(h[0].table).toBe('support_messages');
    expect(h[0].ops).toContainEqual(['eq', 'user_id', 'u-1']);
  });

  it('กดส่ง → insert {user_id, body ตัดช่องว่างหัวท้าย}', async () => {
    await mount('/');
    await openBox();
    await type('  สวัสดีครับ 🙂  ');
    await act(async () => { $<HTMLButtonElement>('.sw-row .btn:not(.chat-pick)')!.click(); });
    await flush();
    expect(inserts()).toEqual([{ table: 'support_messages', v: { user_id: 'u-1', body: 'สวัสดีครับ 🙂' } }]);
    expect(textarea().value).toBe('');
  });

  it('ข้อความว่าง/มีแต่ช่องว่าง → ไม่ส่ง', async () => {
    await mount('/');
    await openBox();
    await type('   \n  ');
    await key(textarea(), { key: 'Enter' });
    await act(async () => { $<HTMLFormElement>('.sw-form')!.requestSubmit(); });
    await flush();
    expect(inserts()).toHaveLength(0);
  });

  it('Enter ส่ง', async () => {
    await mount('/');
    await openBox();
    await type('ถามเรื่องจอง');
    await key(textarea(), { key: 'Enter' });
    expect(inserts()).toHaveLength(1);
  });

  it('Shift+Enter ไม่ส่ง (ขึ้นบรรทัดใหม่)', async () => {
    await mount('/');
    await openBox();
    await type('บรรทัดแรก');
    await key(textarea(), { key: 'Enter', shiftKey: true });
    expect(inserts()).toHaveLength(0);
  });

  it('Enter ระหว่างพิมพ์ผ่าน IME (isComposing) ไม่ส่ง', async () => {
    await mount('/');
    await openBox();
    await type('かな');
    await key(textarea(), { key: 'Enter', isComposing: true });
    expect(inserts()).toHaveLength(0);
  });

  it('Enter ที่ keyCode 229 (IME บางเบราว์เซอร์) ไม่ส่ง', async () => {
    await mount('/');
    await openBox();
    await type('かな');
    await key(textarea(), { key: 'Enter', keyCode: 229 } as KeyboardEventInit);
    expect(inserts()).toHaveLength(0);
  });

  it('ข้อความที่มี HTML แสดงเป็นตัวหนังสือ ไม่สร้าง element', async () => {
    rows = [{ id: 1, from_admin: false, body: '<img src=x onerror="alert(1)"><b>หนา</b>', created_at: '2026-12-17T03:00:00Z' }];
    await mount('/');
    await openBox();
    const list = $('.sw-list')!;
    expect(list.querySelector('img')).toBeNull();
    expect(list.querySelectorAll('b').length).toBe(0); // ข้อความผู้ใช้ไม่มีป้าย "ทีมงาน"
    expect(list.textContent).toContain('<img src=x onerror="alert(1)"><b>หนา</b>');
  });
});

describe('ระบบไม่ตอบ / แชทยาว', () => {
  beforeEach(() => { user = { id: 'u-1' }; });

  it('แชท 1,205 ข้อความ → เห็นข้อความล่าสุด ไม่ใช่ข้อความเก่าสุด', async () => {
    rows = Array.from({ length: 1205 }, (_, i) => ({ id: i + 1, from_admin: false, body: `ข้อความที่ ${i + 1}.`, created_at: new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString() }));
    await mount('/');
    await openBox();
    const all = [...document.querySelectorAll('.sw-list .bubble')].map((b) => b.querySelector('div')!.textContent);
    expect(all).toHaveLength(200);
    expect(all.at(-1)).toBe('ข้อความที่ 1205.');
    expect(all[0]).toBe('ข้อความที่ 1006.');
  });

  it('อ่านแชทไม่ได้ → บอกว่ากำลังลองใหม่ ไม่ค้างที่กำลังโหลด และยังพิมพ์ส่งได้ · รอบถัดไปสำเร็จ → ข้อความขึ้น', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    loadErr = { message: 'timeout' };
    rows = [{ id: 1, from_admin: true, body: 'ตอบแล้วค่ะ', created_at: '2026-12-17T03:00:00Z' }];
    await mount('/');
    await openBox();
    expect($('.sw-list [role=alert]')!.textContent).toContain('กำลังลองใหม่ให้อัตโนมัติ');
    expect($('.sw-list')!.textContent).not.toContain('กำลังโหลด');
    expect(textarea()).not.toBeNull();
    loadErr = null;
    await act(async () => { vi.advanceTimersByTime(5_000); });
    await flush();
    expect($('.sw-list [role=alert]')).toBeNull();
    expect($('.sw-list')!.textContent).toContain('ตอบแล้วค่ะ');
  });

  it('เช็กบัญชีไม่ได้ (เน็ตหลุด) → ไม่บอกว่าต้องเข้าสู่ระบบ · พอรู้ว่าล็อกอินอยู่ แชทใช้ได้', async () => {
    user = null;
    authErr = new AuthRetryableFetchError('Failed to fetch', 0);
    await mount('/');
    await openBox();
    expect($('.sw-guest')).toBeNull();
    expect($('.sw-box')!.textContent).toContain('กำลังโหลด');
    await emitAuth('INITIAL_SESSION', { id: 'u-1' });
    expect(textarea()).not.toBeNull();
  });
});

describe('Esc และโฟกัส', () => {
  it('Esc ปิดกล่อง แล้วโฟกัสกลับไปที่ปุ่มกลม', async () => {
    await mount('/');
    await openBox();
    expect($('.sw-box')).not.toBeNull();
    expect(fab().getAttribute('aria-expanded')).toBe('true');
    await key(document, { key: 'Escape' });
    expect($('.sw-box')).toBeNull();
    expect(document.activeElement).toBe(fab());
  });
});

describe('รีเฟรช 5 วินาที เฉพาะตอนเปิด', () => {
  it('ปิดอยู่ไม่ดึง · เปิดแล้วดึงทุก 5 วิ (4,999 ไม่ดึง / 5,000 ดึง) · ปิดแล้วหยุด', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    user = { id: 'u-1' };
    await mount('/');
    await act(async () => { vi.advanceTimersByTime(30_000); });
    expect(historyLoads()).toHaveLength(0);
    await openBox();
    expect(historyLoads()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(4_999); });
    await flush();
    expect(historyLoads()).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(1); });
    await flush();
    expect(historyLoads()).toHaveLength(2);
    await act(async () => { vi.advanceTimersByTime(5_000); });
    await flush();
    expect(historyLoads()).toHaveLength(3);
    await act(async () => { fab().click(); });
    await act(async () => { vi.advanceTimersByTime(60_000); });
    await flush();
    expect(historyLoads()).toHaveLength(3);
  });

  it('เปิดกล่องค้าง แท็บซ่อน → ไม่ดึง · กลับมาเห็นแท็บ → ดึงทันที', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    user = { id: 'u-1' };
    await mount('/');
    await openBox();
    expect(historyLoads()).toHaveLength(1);
    setVis('hidden');
    await act(async () => { vi.advanceTimersByTime(20_000); });
    await flush();
    expect(historyLoads()).toHaveLength(1);
    await showTab();
    expect(historyLoads()).toHaveLength(2);
  });
});

describe('จุดแดงข้อความใหม่ (เทียบ localStorage sw_seen)', () => {
  beforeEach(() => { user = { id: 'u-1' }; });
  const T_OLD = '2026-12-17T01:00:00.000Z';
  const T_NEW = '2026-12-17T02:00:00.000Z';

  it('ข้อความทีมงานใหม่กว่า sw_seen → มีจุดแดง · เปิดกล่องแล้วหาย และจำเวลาใหม่', async () => {
    seen('u-1', T_OLD);
    adminLast = T_NEW;
    rows = [{ id: 1, from_admin: true, body: 'ทีมงานตอบแล้ว', created_at: T_NEW }];
    await mount('/');
    expect($('.sw-dot')).not.toBeNull();
    // คำถามจุดแดงดูเฉพาะข้อความทีมงานของตัวเอง
    const q = calls.find((c) => c.ops.some((o) => o[0] === 'select' && o[1] === 'created_at'))!;
    expect(q.ops).toContainEqual(['eq', 'user_id', 'u-1']);
    expect(q.ops).toContainEqual(['eq', 'from_admin', true]);
    await openBox();
    expect($('.sw-dot')).toBeNull();
    expect(JSON.parse(localStorage.getItem('sw_seen')!)).toEqual({ uid: 'u-1', at: T_NEW });
    // ปิดแล้วจุดแดงไม่กลับมา
    await act(async () => { fab().click(); });
    expect($('.sw-dot')).toBeNull();
  });

  it('ข้อความทีมงานเท่ากับ sw_seen (เห็นแล้ว) → ไม่มีจุดแดง', async () => {
    seen('u-1', T_NEW);
    adminLast = T_NEW;
    await mount('/');
    expect($('.sw-dot')).toBeNull();
  });

  it('sw_seen เป็นของบัญชีอื่น (uid ไม่ตรง) → มีจุดแดง (ไม่เชื่อค่าของคนอื่น)', async () => {
    seen('u-other', T_NEW); // ต่างจากเคสบนแค่ uid
    adminLast = T_NEW;
    await mount('/');
    expect($('.sw-dot')).not.toBeNull();
  });

  it.each([
    ['ค่ารูปแบบเก่า (string เวลาล้วน)', T_NEW],
    ['JSON เสีย', '{uid:'],
    ['JSON ไม่ใช่ object', '"u-1"'],
    ['at ไม่ใช่ string', JSON.stringify({ uid: 'u-1', at: 123 })],
  ])('sw_seen %s → ถือว่าไม่เคยเห็น มีจุดแดง และไม่ crash', async (_n, v) => {
    localStorage.setItem('sw_seen', v);
    adminLast = T_NEW;
    await mount('/');
    expect($('.sw-fab')).not.toBeNull();
    expect($('.sw-dot')).not.toBeNull();
  });

  it('ไม่เคยเปิด (ไม่มี sw_seen) แต่มีข้อความทีมงาน → มีจุดแดง', async () => {
    adminLast = T_OLD;
    await mount('/');
    expect($('.sw-dot')).not.toBeNull();
  });

  it('ยังไม่มีข้อความจากทีมงาน → ไม่มีจุดแดง', async () => {
    await mount('/');
    expect($('.sw-dot')).toBeNull();
  });
});

describe('จุดแดงเช็กซ้ำ (ปุ่มอยู่ใน layout ไม่ remount)', () => {
  beforeEach(() => { user = { id: 'u-1' }; seen('u-1', '2026-12-17T01:00:00.000Z'); });
  const T_REPLY = '2026-12-17T02:00:00.000Z';
  const dotQueries = () => calls.filter((c) => c.ops.some((o) => o[0] === 'select' && o[1] === 'created_at'));

  it('แอดมินตอบหลัง mount → 29,999 ms ยังไม่ขึ้น · 30,000 ms จุดแดงขึ้น', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await mount('/');
    expect(dotQueries()).toHaveLength(1);
    expect($('.sw-dot')).toBeNull();
    adminLast = T_REPLY; // แอดมินตอบระหว่างลูกค้าอยู่หน้าเดิม
    await act(async () => { vi.advanceTimersByTime(29_999); });
    await flush();
    expect(dotQueries()).toHaveLength(1);
    expect($('.sw-dot')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(1); });
    await flush();
    expect(dotQueries()).toHaveLength(2);
    expect($('.sw-dot')).not.toBeNull();
  });

  it('แอดมินตอบระหว่างลูกค้าท่องเว็บ → เปลี่ยน pathname แล้วจุดแดงขึ้น โดยปุ่มเดิมไม่ remount', async () => {
    await mount('/');
    const before = fab();
    expect($('.sw-dot')).toBeNull();
    adminLast = T_REPLY;
    await navigate('/p/22');
    expect(fab()).toBe(before); // element เดิม = ไม่ได้ remount
    expect(dotQueries()).toHaveLength(2);
    expect($('.sw-dot')).not.toBeNull();
  });

  it('แท็บซ่อนไม่เช็กจุดแดง · กลับมาเห็นแท็บ → เช็กทันที', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await mount('/');
    adminLast = T_REPLY;
    setVis('hidden');
    await act(async () => { vi.advanceTimersByTime(90_000); });
    await flush();
    expect(dotQueries()).toHaveLength(1);
    await showTab();
    expect(dotQueries()).toHaveLength(2);
    expect($('.sw-dot')).not.toBeNull();
  });

  it('เปิดกล่องอยู่ → ไม่ยิงคำถามจุดแดงตอนครบ 30 วิ', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await mount('/');
    await openBox();
    const n = dotQueries().length;
    await act(async () => { vi.advanceTimersByTime(60_000); });
    await flush();
    expect(dotQueries()).toHaveLength(n);
  });
});

describe('ออกจากระบบ / สลับบัญชี (เครื่องสาธารณะ)', () => {
  const A_MSG = 'ความลับของบัญชี A เบอร์ห้อง 301';
  const B_MSG = 'ข้อความของบัญชี B';

  it('logout (SIGNED_OUT) ขณะกล่องเปิด → ลบ sw_seen, แสดงปุ่มล็อกอิน, ไม่เหลือข้อความเก่าใน DOM', async () => {
    user = { id: 'u-A' };
    rowsBy = { 'u-A': [{ id: 1, from_admin: true, body: A_MSG, created_at: '2026-12-17T02:00:00Z' }] };
    await mount('/p/22');
    await openBox();
    expect(document.body.textContent).toContain(A_MSG);
    expect(localStorage.getItem('sw_seen')).not.toBeNull(); // เปิดแล้วจำว่าเห็น
    await emitAuth('SIGNED_OUT', null);
    expect(localStorage.getItem('sw_seen')).toBeNull();
    expect($('.sw-guest a')).not.toBeNull();
    expect($('.sw-row textarea')).toBeNull();
    expect(document.body.textContent).not.toContain(A_MSG);
  });

  it('สลับบัญชี A→B ขณะกล่องเปิด → เห็นเฉพาะข้อความของ B ไม่มีของ A', async () => {
    user = { id: 'u-A' };
    rowsBy = {
      'u-A': [{ id: 1, from_admin: false, body: A_MSG, created_at: '2026-12-17T02:00:00Z' }],
      'u-B': [{ id: 2, from_admin: false, body: B_MSG, created_at: '2026-12-17T03:00:00Z' }],
    };
    await mount('/');
    await openBox();
    expect(document.body.textContent).toContain(A_MSG);
    holdUid = 'u-B'; // ประวัติของ B ยังโหลดไม่เสร็จ: ช่วงนี้ห้ามเห็นของ A ค้างอยู่
    await emitAuth('SIGNED_IN', { id: 'u-B' });
    expect(held.map((h) => h.uid)).toEqual(['u-B']);
    expect(document.body.textContent).not.toContain(A_MSG);
    await act(async () => { held[0].go(); });
    await flush();
    expect(document.body.textContent).not.toContain(A_MSG);
    expect(document.body.textContent).toContain(B_MSG);
    expect(historyLoads().at(-1)!.ops).toContainEqual(['eq', 'user_id', 'u-B']);
  });

  it('ผลโหลดของ A ที่มาช้าหลังสลับเป็น B → ถูกทิ้ง ไม่ทับข้อความของ B', async () => {
    user = { id: 'u-A' };
    rowsBy = {
      'u-A': [{ id: 1, from_admin: false, body: A_MSG, created_at: '2026-12-17T02:00:00Z' }],
      'u-B': [{ id: 2, from_admin: false, body: B_MSG, created_at: '2026-12-17T03:00:00Z' }],
    };
    holdUid = 'u-A'; // ประวัติของ A ค้างอยู่
    await mount('/');
    await openBox();
    expect(held).toHaveLength(1);
    await emitAuth('SIGNED_IN', { id: 'u-B' });
    expect(document.body.textContent).toContain(B_MSG);
    await act(async () => { held[0].go(); }); // คำตอบของ A มาถึงทีหลัง
    await flush();
    expect(document.body.textContent).not.toContain(A_MSG);
    expect(document.body.textContent).toContain(B_MSG);
  });

  it('สลับบัญชี A→B: จุดแดงของ A ไม่ติดไปที่ B', async () => {
    user = { id: 'u-A' };
    adminLast = '2026-12-17T02:00:00Z';
    await mount('/');
    expect($('.sw-dot')).not.toBeNull(); // A มีข้อความใหม่
    adminLast = null; // B ไม่มีข้อความทีมงาน
    await emitAuth('SIGNED_IN', { id: 'u-B' });
    expect($('.sw-dot')).toBeNull();
  });

  it('สลับบัญชี A→B: ส่งข้อความหลังสลับ → insert ด้วย user_id ของ B', async () => {
    user = { id: 'u-A' };
    await mount('/');
    await openBox();
    await emitAuth('SIGNED_IN', { id: 'u-B' });
    await type('ฉันคือ B');
    await act(async () => { $<HTMLButtonElement>('.sw-row .btn:not(.chat-pick)')!.click(); });
    await flush();
    expect(inserts()).toEqual([{ table: 'support_messages', v: { user_id: 'u-B', body: 'ฉันคือ B' } }]);
  });
});

describe('จอสัมผัส (pointer: coarse)', () => {
  beforeEach(() => { user = { id: 'u-1' }; coarse = true; });

  it('Enter ไม่ส่ง (ขึ้นบรรทัดใหม่ได้ ไม่ preventDefault)', async () => {
    await mount('/');
    await openBox();
    await type('ถามเรื่องจอง');
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => { textarea().dispatchEvent(ev); });
    await flush();
    expect(ev.defaultPrevented).toBe(false);
    expect(inserts()).toHaveLength(0);
  });

  it('กดปุ่มส่ง → ส่งได้', async () => {
    await mount('/');
    await openBox();
    await type('ถามเรื่องจอง');
    await key(textarea(), { key: 'Enter' });
    expect(inserts()).toHaveLength(0);
    await act(async () => { $<HTMLButtonElement>('.sw-row .btn:not(.chat-pick)')!.click(); });
    await flush();
    expect(inserts()).toEqual([{ table: 'support_messages', v: { user_id: 'u-1', body: 'ถามเรื่องจอง' } }]);
  });

  it('เดสก์ท็อป (ไม่ coarse) Enter ยัง preventDefault และส่ง', async () => {
    coarse = false;
    await mount('/');
    await openBox();
    await type('ถามเรื่องจอง');
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => { textarea().dispatchEvent(ev); });
    await flush();
    expect(ev.defaultPrevented).toBe(true);
    expect(inserts()).toHaveLength(1);
  });
});
