// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

let rpcs: Record<string, unknown>[] = [];
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ rpc: async (_: string, args: Record<string, unknown>) => { rpcs.push(args); return { error: null }; } }),
}));
vi.mock('@/lib/refresh-cache', () => ({ refreshAll: async () => {} }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
import { PaymentReview, type SlipDup } from '@/app/(site)/admin/Review';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let host: HTMLDivElement;
const mount = async (dups: SlipDup[] = [], noFile = false, knownRef?: string) => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<PaymentReview id={7} dups={dups} noFile={noFile} knownRef={knownRef} />));
};
const btn = (t: string) => [...host.querySelectorAll('button')].find((b) => b.textContent!.includes(t))!;
const type = (sel: string, v: string) => act(async () => {
  const el = host.querySelector<HTMLInputElement>(sel)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
const click = (t: string) => act(async () => { btn(t).click(); });
const dup = (status: string): SlipDup => ({ id: 3, status, when: 'เมื่อวาน', samePayer: false });

beforeEach(() => { rpcs = []; });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it('ส่งเลขอ้างอิงไปกับการอนุมัติ', async () => {
  await mount(); expect(host.querySelector('[role=alert]')).toBeNull();
  await type('#tr7', ' 2026abc123 '); await click('อนุมัติ');
  expect(rpcs).toEqual([{ p_id: 7, p_approve: true, p_reason: null, p_trans_ref: '2026abc123' }]);
});
it('SlipOK อ่านเลขอ้างอิงได้: ใส่ให้ก่อน อนุมัติได้ทันทีและแก้ได้', async () => {
  await mount([], false, '2026known999');
  expect(host.querySelector<HTMLInputElement>('#tr7')!.value).toBe('2026known999');
  await click('อนุมัติ');
  expect(rpcs).toEqual([{ p_id: 7, p_approve: true, p_reason: null, p_trans_ref: '2026known999' }]);
});
it('ไม่กรอกเลขอ้างอิง: ถามก่อน และยกเลิกได้', async () => {
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await mount(); await click('อนุมัติ');
  expect(ask).toHaveBeenCalledOnce(); expect(rpcs).toEqual([]);
});
it('ไฟล์เดียวกับใบที่อนุมัติแล้ว: เตือนและอนุมัติไม่ได้ แต่ปฏิเสธได้', async () => {
  await mount([dup('approved')]);
  expect(host.querySelector('[role=alert]')!.textContent).toContain('ใบ #3 · อนุมัติแล้ว · เมื่อวาน · ผู้ส่งคนละคน');
  expect(btn('อนุมัติ').disabled).toBe(true);
  await type('[aria-label="เหตุผลที่ไม่ผ่าน"]', 'สลิปซ้ำ'); await click('ไม่ผ่าน');
  expect(rpcs).toEqual([{ p_id: 7, p_approve: false, p_reason: 'สลิปซ้ำ', p_trans_ref: null }]);
});
it('ไฟล์เดียวกับใบที่ไม่ผ่าน: เตือนแต่ยังอนุมัติได้ · ไม่มีไฟล์: เตือน', async () => {
  await mount([dup('rejected')], true);
  expect(host.querySelectorAll('[role=alert]')).toHaveLength(2);
  expect(btn('อนุมัติ').disabled).toBe(false);
});
