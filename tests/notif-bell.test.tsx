// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/* ---------- ของปลอม: ไม่ยิงเครือข่าย ไม่พึ่ง Next router ---------- */
let pathname = '/';
let unreadDb = 0; // ค่าที่ rpc notif_unread จะตอบ
let rpcs: string[] = [];
let holdUnread = false; // ค้างคำตอบ notif_unread (จำลองเน็ตช้า)
let held: (() => void)[] = [];
let vis: DocumentVisibilityState = 'visible';

const fakeSb = () => ({
  rpc(fn: string) {
    rpcs.push(fn);
    if (fn === 'notif_unread') {
      const out = { data: unreadDb, error: null }; // ค่า ณ ตอนยิง
      if (holdUnread) return new Promise((r) => held.push(() => r(out)));
      return Promise.resolve(out);
    }
    if (fn === 'notif_mark_seen') unreadDb = 0;
    return Promise.resolve({ data: null, error: null });
  },
  from() {
    const b = {
      select: () => b, order: () => b, limit: () => b,
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res),
    };
    return b;
  },
});

vi.mock('@/lib/supabase/client', () => ({ createClient: () => fakeSb() }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: React.forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement>>((p, ref) => React.createElement('a', { ...p, ref })) };
});

import NotifBell from '@/components/site/NotifBell';
import { LangProvider } from '@/components/site/LangProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
};
const ui = (unread: number) => <LangProvider lang="th"><NotifBell unread={unread} seenAt={null} /></LangProvider>;
const mount = async (unread: number) => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(ui(unread)); });
  await flush();
};
const tick = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); await flush(); };
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const badge = () => $('.bell-n')?.textContent ?? null;
const bell = () => $<HTMLButtonElement>('.bell-b')!;
const polls = () => rpcs.filter((f) => f === 'notif_unread').length;
const navigate = async (p: string) => {
  pathname = p;
  await act(async () => { root!.render(ui(0)); }); // root เดิม = ไม่ remount (เหมือนอยู่ใน layout)
  await flush();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  pathname = '/'; unreadDb = 0; rpcs = []; holdUnread = false; held = []; vis = 'visible';
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  host?.remove(); root = null; host = null;
  vi.useRealTimers();
});

describe('กระดิ่ง: เช็กตัวเลขยังไม่อ่านซ้ำ (อยู่ใน layout ไม่ remount)', () => {
  it('mount ไม่ยิงซ้ำ (ใช้ค่าจาก server) · 29,999 ms ยังไม่ยิง · 30,000 ms ยิงแล้วตัวเลขอัปเดต', async () => {
    await mount(0);
    expect(polls()).toBe(0);
    expect(badge()).toBeNull();
    unreadDb = 3;
    await tick(29_999);
    expect(polls()).toBe(0);
    await tick(1);
    expect(polls()).toBe(1);
    expect(badge()).toBe('3');
  });

  it('เปลี่ยนหน้า (pathname) → เช็กทันที', async () => {
    await mount(0);
    unreadDb = 2;
    await navigate('/p/22');
    expect(polls()).toBe(1);
    expect(badge()).toBe('2');
  });

  it('แท็บซ่อน → ไม่ยิง · กลับมาเห็นแท็บ → ยิงทันที', async () => {
    await mount(0);
    unreadDb = 5;
    vis = 'hidden';
    await tick(120_000);
    expect(polls()).toBe(0);
    vis = 'visible';
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await flush();
    expect(polls()).toBe(1);
    expect(badge()).toBe('5');
  });

  it('เปิดกล่องอยู่ → ไม่ poll', async () => {
    await mount(1);
    await act(async () => { bell().click(); });
    await flush();
    expect($('.bell-p')).not.toBeNull();
    await tick(90_000);
    expect(polls()).toBe(0);
  });

  it('ผลนับที่ยิงก่อนเปิดกล่องแต่มาถึงหลังเปิด → ถูกทิ้ง ตัวเลขไม่เด้งกลับ', async () => {
    unreadDb = 4;
    await mount(4);
    holdUnread = true;
    await tick(30_000); // ยิงไปแล้ว ค้างอยู่ (จะตอบ 4)
    expect(held).toHaveLength(1);
    await act(async () => { bell().click(); }); // เปิดกล่อง → mark seen → 0
    await flush();
    expect(rpcs).toContain('notif_mark_seen');
    expect(badge()).toBeNull();
    await act(async () => { held[0](); }); // คำตอบเก่ามาถึง
    await flush();
    expect(badge()).toBeNull();
  });

  it('ผลเก่ามาถึงหลังเปิดแล้วปิดกล่องไปแล้ว → ยังถูกทิ้ง (epoch ไม่ใช่แค่ open)', async () => {
    unreadDb = 4;
    await mount(4);
    holdUnread = true;
    await tick(30_000);
    await act(async () => { bell().click(); });
    await flush();
    await act(async () => { bell().click(); }); // ปิดกล่อง
    await flush();
    expect($('.bell-p')).toBeNull();
    await act(async () => { held[0](); });
    await flush();
    expect(badge()).toBeNull();
  });

  it('ปิดกล่องแล้ว poll กลับมาทำงาน', async () => {
    await mount(0);
    await act(async () => { bell().click(); });
    await flush();
    await act(async () => { bell().click(); });
    await flush();
    unreadDb = 7;
    await tick(30_000);
    expect(polls()).toBe(1);
    expect(badge()).toBe('7');
  });

  it('unmount → หยุด poll', async () => {
    await mount(0);
    await act(async () => { root!.unmount(); });
    root = null;
    await tick(120_000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(polls()).toBe(0);
  });
});
