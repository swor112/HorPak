// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { pickRows } from './helpers/support-rows';

/* ---------- ของปลอม: ไม่ยิงเครือข่าย ไม่พึ่ง Next router / server action ---------- */
type Msg = { id: number; from_admin: boolean; body: string; created_at: string };
type Call = { table: string; ops: [string, ...unknown[]][] };

let rowsBy: Record<string, Msg[]> = {};
let calls: Call[] = [];
let rpcs: { fn: string; args: unknown }[] = [];
let rpcError: { message: string } | null = null;
let markRet = 0; let markErr: { message: string; code?: string } | null = null;
let queryError: { message: string } | null = null;
let holdUid: string | null = null; // ผลโหลดของ uid นี้ถูก "ค้าง" ไว้ (จำลองเน็ตช้า)
let held: { uid: string; go: () => void }[] = [];
let focused = true;
let vis: DocumentVisibilityState = 'visible';
let coarse = false;
const refresh = vi.fn();

const fakeSb = () => ({
  rpc(fn: string, args: unknown) {
    rpcs.push({ fn, args });
    if (fn === 'admin_mark_support_read') return Promise.resolve(markErr ? { data: null, error: markErr } : { data: markRet, error: null });
    return Promise.resolve(rpcError ? { data: null, error: rpcError } : { data: null, error: null });
  },
  from(table: string) {
    const rec: Call = { table, ops: [] };
    calls.push(rec);
    const b = {
      select: (c: string) => (rec.ops.push(['select', c]), b),
      eq: (k: string, v: unknown) => (rec.ops.push(['eq', k, v]), b),
      order: (k: string, o?: unknown) => (rec.ops.push(['order', k, o]), b),
      gt: (k: string, v: unknown) => (rec.ops.push(['gt', k, v]), b),
      limit: (n: number) => (rec.ops.push(['limit', n]), b),
      then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
        const uid = rec.ops.find((o) => o[0] === 'eq' && o[1] === 'user_id')?.[2] as string;
        // คัดลอกตอนตอบ: แก้ rowsBy ทีหลังไม่กระทบผลที่ส่งไปแล้ว
        const out = queryError ? { data: null, error: queryError } : { data: pickRows(rowsBy[uid] ?? [], rec.ops), error: null };
        if (uid === holdUid) return new Promise((r) => held.push({ uid, go: () => r(out) })).then(res, rej);
        return Promise.resolve(out).then(res, rej);
      },
    };
    return b;
  },
});

vi.mock('@/lib/supabase/client', () => ({ createClient: () => fakeSb() }));
vi.mock('@/lib/refresh-cache', () => ({ refreshAll: async () => {}, refreshListings: async () => {} }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push() {}, replace() {} }), usePathname: () => '/admin', useSearchParams: () => new URLSearchParams() }));

import { SupportReply } from '@/app/(site)/admin/AdminActions';
import { LangProvider } from '@/components/site/LangProvider';
import AutoRefresh from '@/app/(site)/admin/AutoRefresh';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });

const BASE_TITLE = 'แอดมิน · HorSure';
const m = (id: number, from_admin: boolean, body: string, min: number): Msg =>
  ({ id, from_admin, body, created_at: new Date(Date.UTC(2026, 11, 17, 3, min)).toISOString() });

let root: Root | null = null;
let host: HTMLDivElement | null = null;

// ไม่ใช้ setTimeout (บางเคสปลอม setTimeout ด้วย) · ของปลอมตอบด้วย Promise.resolve จึงพอแค่ microtask
const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
};
// key={userId} เหมือน page.tsx (ห้องใหม่ = remount) · ห้องเก่าไม่ปนห้องใหม่อาศัยชั้นนี้
const ui = (userId: string, messages: Msg[]) => <LangProvider lang="th"><SupportReply key={userId} userId={userId} messages={messages} /></LangProvider>;
const mount = async (userId: string, messages: Msg[] = rowsBy[userId] ?? []) => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(ui(userId, messages)); });
  await flush();
};
const tick = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); await flush(); };
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const textarea = () => $<HTMLTextAreaElement>('textarea')!;
const chatText = () => $('.chat')!.textContent ?? '';
const loads = () => calls.filter((c) => c.table === 'support_messages');
const type = async (v: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  await act(async () => { set.call(textarea(), v); textarea().dispatchEvent(new Event('input', { bubbles: true })); });
};
const key = async (init: KeyboardEventInit) => {
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  await act(async () => { textarea().dispatchEvent(ev); });
  await flush();
  return ev;
};
const showTab = async () => {
  vis = 'visible';
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await flush();
};
const replies = () => rpcs.filter((r) => r.fn === 'admin_reply_support');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  rowsBy = { 'u-1': [m(1, false, 'สวัสดีค่ะ จองห้องไม่ได้', 0)] };
  calls = []; rpcs = []; markRet = 0; markErr = null; rpcError = null; queryError = null; holdUid = null; held = []; focused = true; vis = 'visible'; coarse = false;
  refresh.mockClear();
  document.title = BASE_TITLE;
  vi.spyOn(document, 'hasFocus').mockImplementation(() => focused);
  window.matchMedia = ((q: string) => ({
    matches: q === '(pointer: coarse)' && coarse, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  host?.remove(); root = null; host = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('แอดมินเปิดห้องแชทค้างไว้: poll ทุก 5 วิ', () => {
  it('ลูกค้าส่งข้อความใหม่ → 4,999 ms ยังไม่ขึ้น · 5,000 ms ขึ้นเอง (ดึงเฉพาะ user_id ของห้องนี้)', async () => {
    await mount('u-1');
    expect(loads()).toHaveLength(0); // mount ใช้ข้อมูลจาก server ไม่ยิงซ้ำ
    rowsBy['u-1'].push(m(2, false, 'ขอเลขบัญชีคืนเงินด้วยค่ะ', 1));
    await tick(4_999);
    expect(loads()).toHaveLength(0);
    expect(chatText()).not.toContain('ขอเลขบัญชีคืนเงิน');
    await tick(1);
    expect(loads()).toHaveLength(1);
    expect(loads()[0].ops).toContainEqual(['eq', 'user_id', 'u-1']);
    expect(chatText()).toContain('ขอเลขบัญชีคืนเงินด้วยค่ะ');
    expect(chatText()).toContain('สวัสดีค่ะ จองห้องไม่ได้'); // ของเดิมไม่หาย
  });

  it('ข้อความลูกค้าที่เพิ่งเข้ามาไฮไลต์ .fresh แล้วหายหลัง 8 วิ · ของเดิมไม่ไฮไลต์', async () => {
    await mount('u-1');
    rowsBy['u-1'].push(m(2, false, 'ข้อความใหม่', 1));
    await tick(5_000);
    const fresh = () => [...document.querySelectorAll('.bubble.fresh')].map((e) => e.textContent);
    expect(fresh()).toHaveLength(1);
    expect(fresh()[0]).toContain('ข้อความใหม่');
    await tick(7_999);
    expect(fresh()).toHaveLength(1);
    await tick(1);
    expect(fresh()).toHaveLength(0);
  });

  it('แท็บซ่อน → ไม่ poll เลย', async () => {
    await mount('u-1');
    vis = 'hidden';
    await tick(60_000);
    expect(loads()).toHaveLength(0);
  });

  it('แท็บกลับมาให้เห็น (visibilitychange) → โหลดทันที ไม่รอรอบ 5 วิ', async () => {
    await mount('u-1');
    vis = 'hidden';
    await tick(20_000);
    rowsBy['u-1'].push(m(2, false, 'ส่งตอนแอดมินสลับแท็บ', 1));
    await showTab();
    expect(loads()).toHaveLength(1);
    expect(chatText()).toContain('ส่งตอนแอดมินสลับแท็บ');
  });

  it('unmount (ออกจากห้อง) → หยุด poll และเลิกฟัง visibilitychange', async () => {
    await mount('u-1');
    await tick(5_000);
    expect(loads()).toHaveLength(1);
    await act(async () => { root!.unmount(); });
    root = null;
    await tick(60_000);
    await showTab();
    expect(loads()).toHaveLength(1);
  });

  it('ข้อความที่แอดมินพิมพ์ค้างไว้ไม่หายหลัง poll หลายรอบ', async () => {
    await mount('u-1');
    await type('กำลังพิมพ์ตอบ ยังไม่ส่ง 🙏');
    rowsBy['u-1'].push(m(2, false, 'ลูกค้าส่งเพิ่ม', 1));
    await tick(15_000);
    expect(loads()).toHaveLength(3);
    expect(chatText()).toContain('ลูกค้าส่งเพิ่ม');
    expect(textarea().value).toBe('กำลังพิมพ์ตอบ ยังไม่ส่ง 🙏');
  });

  it('โหลดผิดพลาด → แจ้งว่าจะลองใหม่ ข้อความเดิมยังอยู่ · รอบถัดไปสำเร็จแล้วข้อความแจ้งหาย', async () => {
    await mount('u-1');
    queryError = { message: 'timeout' };
    await tick(5_000);
    expect($('[role="status"]')?.textContent).toContain('โหลดข้อความใหม่ไม่สำเร็จ');
    expect(chatText()).toContain('สวัสดีค่ะ จองห้องไม่ได้');
    queryError = null;
    await tick(5_000);
    expect($('[role="status"]')).toBeNull();
  });
});

describe('ผลที่มาช้า', () => {
  it('เปลี่ยนห้อง u-1 → u-2 ระหว่างรอ: ผลของ u-1 ที่มาทีหลังถูกทิ้ง ไม่โผล่ในห้อง u-2', async () => {
    rowsBy['u-2'] = [m(10, false, 'ข้อความของห้อง u-2', 0)];
    holdUid = 'u-1';
    await mount('u-1');
    rowsBy['u-1'].push(m(2, false, 'ความลับห้อง u-1', 1));
    await tick(5_000);
    expect(held.map((h) => h.uid)).toEqual(['u-1']);
    // render ซ้ำใน root เดิม ด้วย key={userId} เหมือนเว็บจริง (page.tsx) → u-1 unmount, u-2 mount ใหม่
    await act(async () => { root!.render(ui('u-2', rowsBy['u-2'])); });
    await flush();
    expect(chatText()).toContain('ข้อความของห้อง u-2');
    const marksBefore = rpcs.filter((r) => r.fn === 'admin_mark_support_read').length;
    await act(async () => { held[0].go(); });
    await flush();
    expect(chatText()).not.toContain('ความลับห้อง u-1');
    expect(chatText()).not.toContain('สวัสดีค่ะ จองห้องไม่ได้');
    expect(chatText()).toContain('ข้อความของห้อง u-2');
    // ผลช้าของ u-1 ไม่ไปสั่ง mark ห้องไหนเพิ่ม และไม่ไฮไลต์อะไรในห้อง u-2
    expect(rpcs.filter((r) => r.fn === 'admin_mark_support_read').length).toBe(marksBefore);
    expect(document.querySelectorAll('.bubble.fresh')).toHaveLength(0);
    // poll ต่อจากนี้ของห้อง u-2 ดึงเฉพาะ u-2 และต่อจาก id ของ u-2 (10) ไม่ใช่ของ u-1
    holdUid = null;
    await tick(5_000);
    expect(loads().at(-1)!.ops).toContainEqual(['eq', 'user_id', 'u-2']);
    expect(loads().at(-1)!.ops).toContainEqual(['gt', 'id', 10]);
  });

  it('รอบเก่าที่ตอบช้ากว่ารอบใหม่ถูกทิ้ง: error ของรอบเก่าไม่ทับผลสำเร็จของรอบใหม่', async () => {
    holdUid = 'u-1';
    await mount('u-1');
    queryError = { message: 'timeout' };
    await tick(5_000); // รอบ 1 ค้าง (จะตอบ error)
    queryError = null;
    rowsBy['u-1'].push(m(2, false, 'รอบสอง', 1));
    await tick(5_000); // รอบ 2 ค้าง (จะตอบสำเร็จ)
    expect(held).toHaveLength(2);
    await act(async () => { held[1].go(); });
    await flush();
    expect(chatText()).toContain('รอบสอง');
    await act(async () => { held[0].go(); }); // รอบ 1 มาถึงทีหลัง
    await flush();
    expect($('[role="status"]')).toBeNull();
    expect(chatText()).toContain('รอบสอง');
  });
});

describe('ชื่อแท็บบอกจำนวนข้อความใหม่ตอนไม่โฟกัส', () => {
  it('ไม่โฟกัส + ลูกค้าส่ง 2 ข้อความ → "(2) ข้อความใหม่ · …" · focus แล้วคืนชื่อเดิม', async () => {
    await mount('u-1');
    focused = false;
    rowsBy['u-1'].push(m(2, false, 'ข้อ 1', 1), m(3, false, 'ข้อ 2', 2));
    await tick(5_000);
    expect(document.title).toBe(`(2) ข้อความใหม่ · ${BASE_TITLE}`);
    focused = true;
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await flush();
    expect(document.title).toBe(BASE_TITLE);
  });

  it('นับสะสมข้ามรอบ และไม่นับซ้ำข้อความเดิม', async () => {
    await mount('u-1');
    focused = false;
    rowsBy['u-1'].push(m(2, false, 'ข้อ 1', 1));
    await tick(5_000);
    expect(document.title).toBe(`(1) ข้อความใหม่ · ${BASE_TITLE}`);
    await tick(5_000); // ไม่มีอะไรใหม่
    expect(document.title).toBe(`(1) ข้อความใหม่ · ${BASE_TITLE}`);
    rowsBy['u-1'].push(m(3, false, 'ข้อ 2', 2));
    await tick(5_000);
    expect(document.title).toBe(`(2) ข้อความใหม่ · ${BASE_TITLE}`);
  });

  it('unmount ขณะชื่อแท็บมีตัวนับ → คืนชื่อเดิม', async () => {
    await mount('u-1');
    focused = false;
    rowsBy['u-1'].push(m(2, false, 'ข้อ 1', 1));
    await tick(5_000);
    expect(document.title).toContain('(1)');
    await act(async () => { root!.unmount(); });
    root = null;
    expect(document.title).toBe(BASE_TITLE);
  });

  it('โฟกัสอยู่ → ข้อความลูกค้าใหม่ไม่เปลี่ยนชื่อแท็บ', async () => {
    await mount('u-1');
    rowsBy['u-1'].push(m(2, false, 'ข้อ 1', 1));
    await tick(5_000);
    expect(chatText()).toContain('ข้อ 1');
    expect(document.title).toBe(BASE_TITLE);
  });

  it('ไม่โฟกัส แต่ข้อความใหม่เป็นของแอดมินเอง (from_admin) → ชื่อแท็บไม่เปลี่ยน', async () => {
    await mount('u-1');
    focused = false;
    rowsBy['u-1'].push(m(2, true, 'แอดมินอีกคนตอบ', 1));
    await tick(5_000);
    expect(chatText()).toContain('แอดมินอีกคนตอบ');
    expect(document.title).toBe(BASE_TITLE);
    expect(document.querySelectorAll('.bubble.fresh')).toHaveLength(0);
  });
});

describe('ปุ่ม "ข้อความใหม่ ↓" เมื่อแอดมินเลื่อนอ่านย้อนหลัง', () => {
  const geo = (el: HTMLElement, h: number, c: number) => {
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => h });
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => c });
  };
  it('อยู่ล่างสุด → ไม่มีปุ่ม · เลื่อนขึ้นไปอ่าน → ข้อความใหม่ขึ้นปุ่ม ไม่กระชาก scrollTop · กดปุ่มแล้วลงล่าง', async () => {
    await mount('u-1');
    const chat = $<HTMLDivElement>('.chat')!;
    geo(chat, 1000, 300);
    chat.scrollTop = 100; // ห่างจากล่าง 600px
    await act(async () => { chat.dispatchEvent(new Event('scroll')); });
    rowsBy['u-1'].push(m(2, false, 'ใหม่ระหว่างอ่านย้อน', 1));
    await tick(5_000);
    expect(chatText()).toContain('ใหม่ระหว่างอ่านย้อน');
    expect(chat.scrollTop).toBe(100);
    const jump = $<HTMLButtonElement>('.chat-jump');
    expect(jump?.textContent).toBe('ข้อความใหม่ ↓');
    await act(async () => { jump!.click(); });
    expect(chat.scrollTop).toBe(1000);
    expect($('.chat-jump')).toBeNull();
  });

  it('อยู่ใกล้ล่างสุด (< 80px) → ข้อความใหม่เลื่อนตาม ไม่มีปุ่ม', async () => {
    await mount('u-1');
    const chat = $<HTMLDivElement>('.chat')!;
    geo(chat, 1000, 300);
    chat.scrollTop = 650; // ห่าง 50px
    await act(async () => { chat.dispatchEvent(new Event('scroll')); });
    geo(chat, 1200, 300);
    rowsBy['u-1'].push(m(2, false, 'ใหม่', 1));
    await tick(5_000);
    expect(chat.scrollTop).toBe(1200);
    expect($('.chat-jump')).toBeNull();
  });
});

describe('ส่งคำตอบ', () => {
  it('Enter ส่ง → rpc admin_reply_support {p_user, p_body} · ล้างช่อง · router.refresh · โหลดทันที', async () => {
    await mount('u-1');
    await type('โอนคืนให้แล้วครับ');
    const ev = await key({ key: 'Enter' });
    expect(ev.defaultPrevented).toBe(true);
    expect(replies()).toEqual([{ fn: 'admin_reply_support', args: { p_user: 'u-1', p_body: 'โอนคืนให้แล้วครับ' } }]);
    expect(textarea().value).toBe('');
    expect(refresh).toHaveBeenCalled();
    expect(loads()).toHaveLength(1); // หลังส่งโหลดทันที ไม่รอ 5 วิ
  });

  it('Shift+Enter ไม่ส่ง', async () => {
    await mount('u-1');
    await type('บรรทัดแรก');
    const ev = await key({ key: 'Enter', shiftKey: true });
    expect(ev.defaultPrevented).toBe(false);
    expect(replies()).toHaveLength(0);
  });

  it.each([
    ['isComposing', { key: 'Enter', isComposing: true }],
    ['keyCode 229', { key: 'Enter', keyCode: 229 } as KeyboardEventInit],
  ])('Enter ระหว่างพิมพ์ผ่าน IME (%s) ไม่ส่ง', async (_n, init) => {
    await mount('u-1');
    await type('かな');
    await key(init);
    expect(replies()).toHaveLength(0);
    expect(textarea().value).toBe('かな');
  });

  it('จอสัมผัส (pointer: coarse) → Enter ไม่ส่ง ไม่ preventDefault', async () => {
    coarse = true;
    await mount('u-1');
    await type('ตอบจากมือถือ');
    const ev = await key({ key: 'Enter' });
    expect(ev.defaultPrevented).toBe(false);
    expect(replies()).toHaveLength(0);
  });

  it('ช่องว่าง/มีแต่ช่องว่าง → Enter ไม่ส่ง', async () => {
    await mount('u-1');
    await type('   \n ');
    await key({ key: 'Enter' });
    expect(replies()).toHaveLength(0);
  });

  it('rpc ผิดพลาด → ข้อความที่พิมพ์ยังอยู่ และแสดง error', async () => {
    rpcError = { message: 'network down' };
    await mount('u-1');
    await type('ข้อความสำคัญ');
    await key({ key: 'Enter' });
    expect(replies()).toHaveLength(1);
    expect(textarea().value).toBe('ข้อความสำคัญ');
    expect($('[role="alert"]')).not.toBeNull();
  });
});

describe('AutoRefresh (หน้ารายการห้องแชท)', () => {
  const mountAR = async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<AutoRefresh />); });
  };
  it('router.refresh ทุก 15 วิตอนแท็บมองเห็น (14,999 ไม่ / 15,000 ใช่)', async () => {
    await mountAR();
    await tick(14_999);
    expect(refresh).not.toHaveBeenCalled();
    await tick(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('แท็บซ่อนไม่ refresh · กลับมาเห็น → refresh ทันที · unmount แล้วหยุด', async () => {
    await mountAR();
    vis = 'hidden';
    await tick(60_000);
    expect(refresh).not.toHaveBeenCalled();
    await showTab();
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => { root!.unmount(); });
    root = null;
    await tick(60_000);
    await showTab();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});


const marks = () => rpcs.filter((r) => r.fn === 'admin_mark_support_read');
const focusWin = async () => { await act(async () => { window.dispatchEvent(new Event('focus')); }); await flush(); };
const hasGt = (c: Call) => c.ops.some((o) => o[0] === 'gt');

describe('แอดมินเปิดอ่านห้องแชท → นับว่าอ่าน (admin_mark_support_read)', () => {
  it('เปิดห้อง (mount) → mark 1 ครั้ง ด้วย {p_user, p_upto = id ลูกค้าสูงสุดที่แสดง}', async () => {
    rowsBy['u-1'] = [m(1, false, 'แรก', 0), m(4, false, 'สี่', 1), m(7, true, 'ทีมงานตอบ', 2)];
    await mount('u-1');
    // id 7 เป็นของทีมงาน → ขอบบนคือ id ลูกค้าสูงสุด (4) ไม่ใช่ id สูงสุดของห้อง
    expect(marks()).toEqual([{ fn: 'admin_mark_support_read', args: { p_user: 'u-1', p_upto: 4 } }]);
  });

  it('poll ได้ข้อความลูกค้าใหม่ (id 9) ขณะมองเห็น+โฟกัส → mark ด้วย p_upto = 9', async () => {
    await mount('u-1');
    expect(marks().map((r) => r.args)).toEqual([{ p_user: 'u-1', p_upto: 1 }]);
    rowsBy['u-1'].push(m(9, false, 'ใหม่ id 9', 1));
    await tick(5_000);
    expect(chatText()).toContain('ใหม่ id 9');
    expect(marks().map((r) => r.args)).toEqual([{ p_user: 'u-1', p_upto: 1 }, { p_user: 'u-1', p_upto: 9 }]);
  });

  it.each([
    ['มีแต่ข้อความทีมงาน', [m(3, true, 'ทีมงานทักก่อน', 0)]],
    ['ห้องว่าง', [] as Msg[]],
  ])('%s → ไม่เรียก mark เลย (ทั้ง mount, poll, focus, แท็บกลับมา)', async (_n, rows) => {
    rowsBy['u-1'] = [...rows];
    await mount('u-1');
    rowsBy['u-1'].push(m(5, true, 'ทีมงานตอบเพิ่ม', 1));
    await tick(5_000);
    expect(chatText()).toContain('ทีมงานตอบเพิ่ม');
    await focusWin();
    vis = 'hidden';
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await showTab();
    expect(marks()).toHaveLength(0);
  });

  it('ข้อมูลใหม่มาถึงระหว่างทาง: id 3 เข้า DB ระหว่าง poll ที่ดึง id 2 → mark p_upto = 2 ไม่ใช่ 3', async () => {
    holdUid = 'u-1';
    await mount('u-1');
    rowsBy['u-1'].push(m(2, false, 'สอง', 1));
    await tick(5_000); // poll รอบนี้ได้ผลแค่ id 2 (ค้างไว้)
    rowsBy['u-1'].push(m(3, false, 'สาม ยังไม่ขึ้นจอ', 2));
    await act(async () => { held[0].go(); });
    await flush();
    expect(chatText()).not.toContain('สาม ยังไม่ขึ้นจอ');
    expect(marks().at(-1)!.args).toEqual({ p_user: 'u-1', p_upto: 2 });
  });

  it('ไม่โฟกัส: poll ได้ id 2 (ขึ้นจอ ไม่ mark) · id 3 เข้า DB แต่ยังไม่โหลด · โฟกัสกลับ → p_upto = 2 · poll ได้ id 3 → p_upto = 3', async () => {
    await mount('u-1');
    focused = false;
    rowsBy['u-1'].push(m(2, false, 'สอง', 1));
    await tick(5_000);
    expect(chatText()).toContain('สอง');
    expect(marks()).toHaveLength(1);
    rowsBy['u-1'].push(m(3, false, 'สาม', 2)); // ยังไม่ถึงรอบ poll
    focused = true;
    await focusWin();
    expect(chatText()).not.toContain('สาม');
    expect(marks().map((r) => r.args)).toEqual([{ p_user: 'u-1', p_upto: 1 }, { p_user: 'u-1', p_upto: 2 }]);
    await tick(5_000);
    expect(marks().at(-1)!.args).toEqual({ p_user: 'u-1', p_upto: 3 });
    expect(marks()).toHaveLength(3);
  });

  it('แท็บซ่อน: prop ใหม่ (id 6) ไม่ mark · กลับมาเห็น → mark p_upto = 6 · ข้อความ id 8 ที่ได้จากโหลดทั้งห้องตอนกลับมา → mark p_upto = 8', async () => {
    await mount('u-1');
    vis = 'hidden';
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    rowsBy['u-1'].push(m(6, false, 'หก มาทาง refresh', 1));
    await act(async () => { root!.render(ui('u-1', [...rowsBy['u-1']])); });
    await flush();
    expect(marks()).toHaveLength(1);
    rowsBy['u-1'].push(m(8, false, 'แปด ยังไม่ขึ้นจอ', 2));
    await showTab();
    const args = marks().map((r) => r.args);
    expect(args[1]).toEqual({ p_user: 'u-1', p_upto: 6 }); // ตอนกลับมาจอมีแค่ถึง 6
    expect(args.at(-1)).toEqual({ p_user: 'u-1', p_upto: 8 }); // หลังโหลดแล้ว 8 ขึ้นจอ
    expect(args.every((a) => (a as { p_upto: number }).p_upto <= 8)).toBe(true);
  });

  it('error ทั่วไป (57014) ตอน mount → แท็บซ่อนแล้วกลับมาเห็น → mark ซ้ำด้วย p_upto เดิม · สำเร็จแล้วกลับมาอีกไม่ mark ซ้ำ', async () => {
    markErr = { message: 'timeout', code: '57014' };
    await mount('u-1');
    expect(marks()).toHaveLength(1);
    markErr = null;
    vis = 'hidden';
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await showTab();
    expect(marks().map((r) => r.args)).toEqual([{ p_user: 'u-1', p_upto: 1 }, { p_user: 'u-1', p_upto: 1 }]);
    vis = 'hidden';
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await showTab();
    expect(marks()).toHaveLength(2);
  });

  it('error ทั่วไป ตอน mount → focus กลับ → mark ซ้ำ', async () => {
    markErr = { message: 'timeout', code: '57014' };
    await mount('u-1');
    markErr = null;
    await focusWin();
    expect(marks()).toHaveLength(2);
  });

  it.each(['42883', 'PGRST202'])('error %s (ฟังก์ชันหาย) ตอน mount → แท็บกลับมาเห็น/focus → ไม่เรียกซ้ำ', async (code) => {
    markErr = { message: 'function not found', code };
    await mount('u-1');
    vis = 'hidden';
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await showTab();
    await focusWin();
    expect(marks()).toHaveLength(1);
  });

  it('poll หลายรอบไม่มีข้อความใหม่ → ไม่ mark เพิ่ม · poll ใช้ gt(id, maxId)', async () => {
    await mount('u-1');
    await tick(15_000);
    expect(loads()).toHaveLength(3);
    expect(marks()).toHaveLength(1);
    expect(loads().every((c) => c.ops.some((o) => o[0] === 'gt' && o[1] === 'id' && o[2] === 1))).toBe(true);
  });

  it('ข้อความลูกค้าใหม่ขณะมองเห็น+โฟกัส → mark 1 ครั้ง · maxId ขยับเป็น id ใหม่', async () => {
    await mount('u-1');
    rowsBy['u-1'].push(m(2, false, 'ใหม่', 1));
    await tick(5_000);
    expect(marks()).toHaveLength(2);
    await tick(5_000);
    expect(marks()).toHaveLength(2);
    expect(loads().at(-1)!.ops).toContainEqual(['gt', 'id', 2]);
  });

  it('ข้อความใหม่เป็นของแอดมิน (from_admin) → ไม่ mark', async () => {
    await mount('u-1');
    rowsBy['u-1'].push(m(2, true, 'แอดมินอีกคนตอบ', 1));
    await tick(5_000);
    expect(chatText()).toContain('แอดมินอีกคนตอบ');
    expect(marks()).toHaveLength(1);
    expect(loads().at(-1)!.ops).toContainEqual(['gt', 'id', 1]);
    await tick(5_000);
    expect(loads().at(-1)!.ops).toContainEqual(['gt', 'id', 2]); // maxId นับข้อความแอดมินด้วย
  });

  it('ไม่โฟกัส → ข้อความใหม่ไม่ mark · โฟกัสกลับ → mark 1 ครั้ง · โฟกัสซ้ำไม่ mark', async () => {
    await mount('u-1');
    focused = false;
    rowsBy['u-1'].push(m(2, false, 'ระหว่างไม่โฟกัส', 1));
    await tick(5_000);
    expect(chatText()).toContain('ระหว่างไม่โฟกัส');
    expect(marks()).toHaveLength(1);
    focused = true;
    await focusWin();
    expect(marks()).toHaveLength(2);
    await focusWin();
    expect(marks()).toHaveLength(2);
  });

  it('โฟกัสกลับโดยไม่มีข้อความค้าง → ไม่ mark', async () => {
    await mount('u-1');
    focused = false;
    await tick(10_000);
    focused = true;
    await focusWin();
    expect(marks()).toHaveLength(1);
  });

  it('แท็บซ่อน: ข้อความมาทาง prop (router.refresh) → ไม่ mark · แท็บกลับมา → mark', async () => {
    await mount('u-1');
    vis = 'hidden';
    rowsBy['u-1'].push(m(2, false, 'มาตอนซ่อน', 1));
    await act(async () => { root!.render(ui('u-1', [...rowsBy['u-1']])); });
    await flush();
    expect(marks()).toHaveLength(1);
    await showTab();
    expect(marks()).toHaveLength(2);
  });

  it('คืน > 0 → router.refresh 1 ครั้ง · prop ใหม่จาก refresh ไม่ทำให้ mark/refresh วนซ้ำ', async () => {
    markRet = 2; // ไม่เปลี่ยนเป็น 0: ถ้าโค้ด mark ซ้ำตอนรับ prop จะ refresh เพิ่มทันที
    await mount('u-1');
    expect(refresh).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 3; i++) { await act(async () => { root!.render(ui('u-1', [...rowsBy['u-1']])); }); await flush(); }
    await tick(10_000);
    expect(marks()).toHaveLength(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('คืน 0 → ไม่ refresh', async () => {
    markRet = 0;
    await mount('u-1');
    expect(marks()).toHaveLength(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each(['PGRST202', '42883'])('RPC ยังไม่ deploy (%s) → ไม่พัง ไม่มี alert ไม่ลองซ้ำ (ทั้ง poll และ focus)', async (code) => {
    markErr = { message: 'function not found', code };
    await mount('u-1');
    rowsBy['u-1'].push(m(2, false, 'ข้อความหลัง RPC พัง', 1));
    await tick(5_000);
    focused = false;
    rowsBy['u-1'].push(m(3, false, 'อีกข้อ', 2));
    await tick(5_000);
    focused = true;
    await focusWin();
    expect(chatText()).toContain('ข้อความหลัง RPC พัง');
    expect(chatText()).toContain('อีกข้อ');
    expect(marks()).toHaveLength(1);
    expect($('[role="alert"]')).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('error อื่น (ไม่ใช่ฟังก์ชันหาย) → เงียบ · ข้อความลูกค้าถัดไปยัง mark ได้', async () => {
    markErr = { message: 'timeout', code: '57014' };
    await mount('u-1');
    expect($('[role="alert"]')).toBeNull();
    rowsBy['u-1'].push(m(2, false, 'ใหม่', 1));
    await tick(5_000);
    expect(marks()).toHaveLength(2);
  });

  it('แท็บกลับมา (visibilitychange) → โหลดทั้งห้อง ไม่มี gt · เก็บข้อความ id ต่ำที่ commit ทีหลังได้', async () => {
    rowsBy['u-1'] = [m(1, false, 'แรก', 0), m(5, false, 'ห้า', 5)];
    await mount('u-1');
    await tick(5_000);
    expect(hasGt(loads().at(-1)!)).toBe(true);
    vis = 'hidden';
    await tick(10_000);
    rowsBy['u-1'].splice(1, 0, m(3, false, 'สาม commit ช้า', 3)); // id 3 < maxId 5 → gt ข้าม
    await showTab();
    expect(hasGt(loads().at(-1)!)).toBe(false);
    expect(chatText()).toContain('สาม commit ช้า');
  });

  it('timers ไม่สะสม: หลังไฮไลต์หมดเวลา เหลือแค่ setInterval ตัวเดียว · unmount แล้วเหลือ 0', async () => {
    await mount('u-1');
    for (let i = 2; i < 6; i++) { rowsBy['u-1'].push(m(i, false, 'y' + i, i)); await tick(5_000); }
    await tick(10_000);
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => { root!.unmount(); });
    root = null;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('unmount ขณะไฮไลต์ .fresh ยังไม่หมดเวลา → timer ไฮไลต์ถูกล้างด้วย (เหลือ 0)', async () => {
    await mount('u-1');
    rowsBy['u-1'].push(m(2, false, 'ใหม่', 1));
    await tick(5_000);
    expect(document.querySelectorAll('.bubble.fresh')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(2); // setInterval + ไฮไลต์ 8 วิ
    await act(async () => { root!.unmount(); });
    root = null;
    expect(vi.getTimerCount()).toBe(0);
  });
});
