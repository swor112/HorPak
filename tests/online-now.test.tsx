// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const rpc = vi.fn();
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: (...a: unknown[]) => ({ abortSignal: () => rpc(...a) }) }) }));
import OnlineNow, { ONLINE_MS, shortCount, visitorId } from '@/components/site/OnlineNow';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let host: HTMLDivElement; let vis = 'visible';
Object.defineProperty(document, 'visibilityState', { get: () => vis, configurable: true });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const flip = (v: string) => act(async () => { vis = v; document.dispatchEvent(new Event('visibilitychange')); });
const show = async () => { await act(async () => root.render(<OnlineNow />)); await wait(0); };
const pill = () => host.querySelector('.onl-p')?.textContent;
beforeEach(() => { vi.useFakeTimers(); vis = 'visible'; localStorage.clear(); rpc.mockReset().mockResolvedValue({ data: 12, error: null }); host = document.createElement('div'); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); });

it('แสดงจำนวน และอัปเดตทุกนาที', async () => {
  await show();
  expect(pill()).toBe('ออนไลน์ 12 คน');
  rpc.mockResolvedValue({ data: 0, error: null });
  await wait(ONLINE_MS);
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(pill()).toBe('ออนไลน์ 1 คน');
});
it('แท็บซ่อนไม่ส่ง · สลับแท็บถี่ๆ ไม่ยิงรัว', async () => {
  await show();
  await flip('hidden'); await wait(ONLINE_MS * 3);
  expect(rpc).toHaveBeenCalledTimes(1);
  await flip('visible'); await flip('hidden'); await flip('visible'); await flip('hidden'); await flip('visible');
  expect(rpc).toHaveBeenCalledTimes(2);
});
it('ระบบล่ม: พลาด 1-2 ครั้งยังโชว์เลขเดิม ครั้งที่ 3 ซ่อน แล้วกลับมาเองเมื่อหาย', async () => {
  await show();
  rpc.mockRejectedValueOnce(new Error('net')).mockResolvedValue({ data: null, error: { message: 'x' } });
  await wait(ONLINE_MS * 2);
  expect(pill()).toBe('ออนไลน์ 12 คน');
  await wait(ONLINE_MS);
  expect(pill()).toBeUndefined();
  rpc.mockResolvedValue({ data: 3, error: null });
  await wait(ONLINE_MS);
  expect(pill()).toBe('ออนไลน์ 3 คน');
});
it('ปิดหน้าแล้วหยุดส่ง', async () => {
  await show(); await act(async () => root.render(null)); await wait(ONLINE_MS * 2);
  expect(rpc).toHaveBeenCalledTimes(1);
});
it('รหัสเครื่องเดิมภายในวัน เปลี่ยนใหม่เมื่อครบวัน ค่าเสียสร้างใหม่ ที่เก็บถูกปิดก็ไม่พัง', () => {
  const a = visitorId(1000);
  expect(visitorId(2000)).toBe(a);
  expect(visitorId(1000 + 86_400_000)).not.toBe(a);
  localStorage.setItem('inroom-online', 'พัง');
  expect(visitorId(5)).toMatch(/^[0-9a-f-]{36}$/);
  const g = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  expect(visitorId()).toBe(visitorId());
  g.mockRestore();
});
it('เลขย่อ', () => expect([999, 1000, 1999, 12345].map(shortCount)).toEqual(['999', '1k', '1.9k', '12.3k']));
