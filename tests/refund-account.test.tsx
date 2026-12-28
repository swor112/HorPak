// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { REFUND_BANKS, refundAccountError } from '@/lib/moderation';
import { REFUND_BANK_EN } from '@/lib/i18n';

const rpc = vi.fn(async (..._a: unknown[]) => ({ data: 1, error: null }));
const data: Record<string, unknown> = {
  payments: [{ id: 5, kind: 'booking_fee', amount: 75, ref: 'R', reviewed_at: '2026-12-28T10:00:00Z', refunded_amount: 0 }], disputes: [], app_settings: { reserve_hold_h: 72 },
};
const from = (t: string) => { const q: Record<string, unknown> = {}; for (const k of ['select', 'eq', 'gte', 'order', 'single']) q[k] = () => q; q.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: data[t], error: null }).then(r); return q; };
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ from, rpc }) }));
vi.mock('@/components/site/LangProvider', () => ({ useT: () => ({ lang: 'th', t: (th: string) => th }) }));
import Disputes from '@/app/(site)/support/Disputes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let host: HTMLDivElement;
const set = async (id: string, v: string) => {
  const el = host.querySelector<HTMLInputElement>('#' + id)!;
  await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, v); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
};
const submit = () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'ส่งเรื่อง')!;
beforeEach(async () => {
  rpc.mockClear(); host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
  await act(async () => { root.render(<Disputes uid="u" preselect={5} />); await new Promise((r) => setTimeout(r, 20)); });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

describe('ฟอร์มขอเงินคืน: บัญชีรับเงินคืน', () => {
  it('ต้องกรอกครบก่อนส่ง แล้วส่งเลขที่ตัดขีดแล้ว', async () => {
    await set('dreason', 'room_taken');
    expect(submit().disabled).toBe(true);
    await set('dbank', 'kbank'); await set('dacc', '123-4-56789-0'); await set('dname', ' เอ บี ');
    expect(submit().disabled).toBe(false);
    await act(async () => { submit().click(); });
    expect(rpc).toHaveBeenCalledWith('open_dispute', { p_payment_id: 5, p_kind: 'refund', p_detail: '', p_reason: 'room_taken', p_refund_to: { bank: 'kbank', account: '1234567890', name: 'เอ บี' } });
  });
  it('เรื่องอื่นไม่ถามบัญชี และไม่ส่งไป', async () => {
    await set('dkind', 'scam');
    expect(host.querySelector('#dacc')).toBeNull();
    await set('ddetail', 'ถูกหลอก');
    await act(async () => { submit().click(); });
    expect(rpc.mock.calls[0][1]).not.toHaveProperty('p_refund_to');
  });
});

describe('ตรวจเลขบัญชี', () => {
  it.each([['', '1234567890', 'เอ บี', 'bank'], ['kbank', '12345', 'เอ บี', 'account'], ['promptpay', '1234567890', 'เอ บี', 'account'], ['kbank', '1234567890', ' ', 'name'],
    ['promptpay', '081-234-5678', 'เอ บี', null], ['promptpay', '1234567890123', 'เอ บี', null], ['gsb', '020012345678', 'เอ บี', null]])('%s %s %s → %s', (b, a, n, r) => {
    expect(refundAccountError(b, a, n)).toBe(r);
  });
  it('รายชื่อธนาคารตรงกับฐานข้อมูลทั้งสองจุด และมีภาษาอังกฤษครบ', () => {
    const sql = readFileSync('supabase/migrations/20261228000002_refund_account.sql', 'utf8');
    const lists = [...sql.matchAll(/in \(('promptpay'[^)]*)\)/g)].map((m) => [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]).sort());
    expect(lists).toEqual([Object.keys(REFUND_BANKS).sort(), Object.keys(REFUND_BANKS).sort()]);
    expect(Object.keys(REFUND_BANK_EN).sort()).toEqual(Object.keys(REFUND_BANKS).sort());
  });
});
