// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/* ---------- ของปลอม: ไม่ยิงเครือข่าย ไม่พึ่ง Next router / server action ---------- */
type Res = { data?: unknown; error?: { message: string } | null };
type Call = { fn: string; args: unknown };

let calls: Call[] = [];
let testerRes: () => Promise<Res> = () => Promise.resolve({ data: false, error: null });
let skipRes: () => Promise<Res> = () => Promise.resolve({ data: 'open', error: null });
const refresh = vi.fn();
const refreshListings = vi.fn(() => Promise.resolve());

const fakeSb = () => ({
  rpc(fn: string, args?: unknown) {
    calls.push({ fn, args });
    if (fn === 'is_payment_tester') return testerRes();
    if (fn === 'test_skip_payment') return skipRes();
    return Promise.resolve({ data: null, error: { message: `ไม่ได้จำลอง ${fn}` } });
  },
  storage: { from: () => ({ upload: () => Promise.resolve({ error: { message: 'ไม่ควรถูกเรียก' } }) }) },
  functions: { invoke: () => Promise.resolve({ data: null, error: { message: 'ไม่ควรถูกเรียก' } }) },
});

vi.mock('@/lib/supabase/client', () => ({ createClient: () => fakeSb() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/refresh-cache', () => ({ refreshListings: () => refreshListings(), refreshAll: () => Promise.resolve() }));

import BookingPay from '@/components/site/BookingPay';
import { LangProvider } from '@/components/site/LangProvider';
import type { Lang } from '@/lib/i18n';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const flush = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const deadline = () => new Date(Date.now() + 20 * 60_000).toISOString();
const mount = async (lang: Lang = 'th', o: { pending?: boolean; requestId?: number } = {}) => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<LangProvider lang={lang}><BookingPay requestId={o.requestId ?? 4321} amount={375} deadline={deadline()} uid="u-1" resale={false} house slip={o.pending ? { paid: null, pending: { sentAt: new Date().toISOString(), recheckAt: null }, rejected: null } : null} /></LangProvider>);
  });
  await flush();
};
const skipBtn = () => [...document.querySelectorAll('button')].find((b) => /ข้ามการชำระ|Skip payment|กำลังดำเนินการ|Working/.test(b.textContent ?? '')) ?? null;
const rpcCalls = (fn: string) => calls.filter((c) => c.fn === fn);

beforeEach(() => {
  calls = [];
  testerRes = () => Promise.resolve({ data: false, error: null });
  skipRes = () => Promise.resolve({ data: 'open', error: null });
  refresh.mockReset();
  refreshListings.mockReset();
  refreshListings.mockImplementation(() => Promise.resolve());
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  host?.remove(); root = null; host = null;
  vi.restoreAllMocks();
});

describe('BookingPay: ปุ่มข้ามการชำระ (ทดสอบ) เห็นเฉพาะบัญชีทดสอบ', () => {
  it('ไม่ใช่ tester (is_payment_tester = false) → ไม่เห็นปุ่ม และไม่มีกล่องโหมดทดสอบ', async () => {
    await mount();
    expect(rpcCalls('is_payment_tester')).toHaveLength(1);
    expect(skipBtn()).toBeNull();
    expect(document.body.textContent).not.toContain('โหมดทดสอบ');
    // ปุ่มชำระปกติยังอยู่
    expect(document.body.textContent).toContain('ชำระเสร็จสิ้น');
  });

  it('ตอบค่าที่ไม่ใช่ true เป๊ะ (null, "true", 1) → ไม่เห็นปุ่ม', async () => {
    for (const data of [null, 'true', 1]) {
      testerRes = () => Promise.resolve({ data, error: null });
      await mount();
      expect(skipBtn()).toBeNull();
      await act(async () => { root?.unmount(); });
      host?.remove();
    }
  });

  it('is_payment_tester ตอบ error (เช่นยังไม่มีฟังก์ชันในฐาน) → ซ่อนเงียบ ไม่แสดงข้อความ error', async () => {
    testerRes = () => Promise.resolve({ data: true, error: { message: 'function public.is_payment_tester() does not exist' } });
    await mount();
    expect(skipBtn()).toBeNull();
    expect(document.body.textContent).not.toContain('does not exist');
    expect(document.querySelector('.err')).toBeNull();
  });

  it('is_payment_tester reject (เน็ตหลุด) → ไม่พัง ไม่เห็นปุ่ม หน้าชำระยังใช้ได้', async () => {
    testerRes = () => Promise.reject(new Error('network down'));
    await mount();
    expect(skipBtn()).toBeNull();
    expect(document.body.textContent).toContain('ชำระค่าจอง');
  });

  it('tester → เห็นปุ่ม "ข้ามการชำระ (ทดสอบ)" พร้อมคำเตือน · ภาษาอังกฤษ "Skip payment (test)"', async () => {
    testerRes = () => Promise.resolve({ data: true, error: null });
    await mount();
    expect(skipBtn()?.textContent).toBe('ข้ามการชำระ (ทดสอบ)');
    expect(document.body.textContent).toContain('โหมดทดสอบ');
    await act(async () => { root?.unmount(); });
    host?.remove();
    await mount('en');
    expect(skipBtn()?.textContent).toBe('Skip payment (test)');
    expect(document.body.textContent).toContain('Test mode');
    expect(document.body.textContent).not.toMatch(/ข้ามการชำระ|โหมดทดสอบ/);
  });

  it('ส่งสลิปแล้วรอตรวจ (pending) → ไม่มีปุ่มข้ามการชำระ', async () => {
    testerRes = () => Promise.resolve({ data: true, error: null });
    await mount('th', { pending: true });
    expect(skipBtn()).toBeNull();
  });
});

describe('BookingPay: กดข้ามการชำระ', () => {
  beforeEach(() => { testerRes = () => Promise.resolve({ data: true, error: null }); });

  it('กดแล้วยืนยัน → เรียก test_skip_payment ด้วย { p_request_id } ของคำขอนี้ครั้งเดียว แล้ว refresh', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await mount('th', { requestId: 98765 });
    await act(async () => { skipBtn()!.click(); });
    await flush();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toContain('ข้ามการชำระ');
    expect(rpcCalls('test_skip_payment')).toEqual([{ fn: 'test_skip_payment', args: { p_request_id: 98765 } }]);
    expect(refreshListings).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.err')).toBeNull();
    // ไม่ไปแตะเส้นทางสลิปจริง
    expect(rpcCalls('submit_payment')).toHaveLength(0);
  });

  it('ข้อความยืนยันเป็นภาษาอังกฤษเมื่อเลือก en', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await mount('en');
    await act(async () => { skipBtn()!.click(); });
    expect(confirm.mock.calls[0][0]).toMatch(/^Test mode: skip payment/);
  });

  it('ยกเลิกที่ confirm → ไม่เรียก RPC ไม่ refresh', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await mount();
    await act(async () => { skipBtn()!.click(); });
    await flush();
    expect(rpcCalls('test_skip_payment')).toHaveLength(0);
    expect(refreshListings).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(skipBtn()!.disabled).toBe(false);
  });

  it('RPC ตอบ error → แสดงข้อความจากฐานข้อมูล ไม่ refresh ปุ่มกดได้อีก ไม่พัง', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    skipRes = () => Promise.resolve({ data: null, error: { message: 'บัญชีนี้ใช้ปุ่มทดสอบไม่ได้' } });
    await mount();
    await act(async () => { skipBtn()!.click(); });
    await flush();
    expect(document.querySelector('.err')?.textContent).toBe('บัญชีนี้ใช้ปุ่มทดสอบไม่ได้');
    expect(refresh).not.toHaveBeenCalled();
    expect(skipBtn()!.disabled).toBe(false);
    expect(skipBtn()!.textContent).toBe('ข้ามการชำระ (ทดสอบ)');
  });

  it('RPC reject (เน็ตหลุด) → แสดงข้อความ ไม่ unhandled rejection', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    skipRes = () => Promise.reject(new Error('Failed to fetch'));
    await mount();
    await act(async () => { skipBtn()!.click(); });
    await flush();
    expect(document.querySelector('.err')?.textContent).toBe('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('ระหว่างรอ RPC ปุ่มถูกปิดและขึ้น "กำลังดำเนินการ..." กันกดซ้ำ', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    let done!: (r: Res) => void;
    skipRes = () => new Promise<Res>((r) => { done = r; });
    await mount();
    await act(async () => { skipBtn()!.click(); });
    expect(skipBtn()!.disabled).toBe(true);
    expect(skipBtn()!.textContent).toBe('กำลังดำเนินการ...');
    await act(async () => { skipBtn()!.click(); }); // disabled → ไม่ยิงซ้ำ
    expect(rpcCalls('test_skip_payment')).toHaveLength(1);
    await act(async () => { done({ data: 'open', error: null }); });
    await flush();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('refreshListings ล้มเหลว ยัง router.refresh() ให้เห็นสถานะใหม่', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    refreshListings.mockImplementation(() => Promise.reject(new Error('action failed')));
    // ต้องไม่มี unhandled rejection (โค้ดจับด้วย .catch ก่อน .finally)
    const onUnhandled = vi.fn();
    process.on('unhandledRejection', onUnhandled);
    try {
      await mount();
      await act(async () => { skipBtn()!.click(); });
      await flush();
      expect(refresh).toHaveBeenCalledTimes(1);
      await new Promise((r) => setTimeout(r, 20));
      expect(onUnhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
