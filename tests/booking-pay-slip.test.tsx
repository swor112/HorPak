// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

/* ---------- ของปลอม: ไม่ยิงเครือข่าย ---------- */
let uploads: string[] = [];
let rpcs: { fn: string; args: Record<string, unknown> }[] = [];
let upload: { error: { message: string } | null } = { error: null };
let fnRes: { data: unknown; error: Error | null } = { data: { status: 'approved' }, error: null };
let submitErr: { code: string; message: string } | null = null;
const refresh = vi.fn();

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'is_payment_tester') return { data: false, error: null };
      rpcs.push({ fn, args });
      return { data: null, error: submitErr };
    },
    storage: { from: () => ({ upload: async (p: string) => { uploads.push(p); return upload; } }) },
    functions: { invoke: async () => fnRes },
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push() {}, replace() {} }) }));
vi.mock('@/lib/refresh-cache', () => ({ refreshListings: async () => { throw new Error('offline'); }, refreshAll: async () => {} }));
vi.mock('@/components/site/PromptPayQR', () => ({ default: () => <i data-qr /> }));
vi.mock('@/lib/image', () => ({ NotImageError: class extends Error {}, cleanSlip: async (f: File) => f }));

import BookingPay from '@/components/site/BookingPay';
import { LangProvider } from '@/components/site/LangProvider';
import type { SlipState } from '@/lib/bookings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null; let host: HTMLDivElement | null = null;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const soon = () => new Date(Date.now() + 600_000).toISOString();
type P = Partial<React.ComponentProps<typeof BookingPay>>;
const show = async (o: P = {}) => {
  if (!host) { host = document.createElement('div'); document.body.append(host); root = createRoot(host); }
  await act(async () => root!.render(<LangProvider lang="th"><BookingPay requestId={77} amount={90} deadline={soon()} uid="u-1" resale={false} {...o} /></LangProvider>));
  await flush();
};
const pickAndSend = async () => {
  const input = host!.querySelector<HTMLInputElement>('#slip-77')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'slip.jpg', { type: 'image/jpeg' })] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => { [...host!.querySelectorAll('button')].find((b) => b.textContent!.includes('ส่งสลิป'))!.click(); });
  await flush();
};
const sendSlip = async (o: P = {}) => { await show(o); await pickAndSend(); };
const state = (o: Partial<SlipState> = {}): SlipState => ({ paid: null, pending: null, rejected: null, ...o });
const waits = (recheckAt: string | null = null, sentAt = new Date().toISOString()): SlipState => state({ pending: { sentAt, recheckAt } });
const text = () => host!.textContent ?? '';
const err = () => host!.querySelector('.err')?.textContent ?? '';

beforeEach(() => { uploads = []; rpcs = []; upload = { error: null }; fnRes = { data: { status: 'approved' }, error: null }; submitErr = null; refresh.mockReset(); });
afterEach(async () => { await act(async () => root?.unmount()); host?.remove(); root = null; host = null; vi.useRealTimers(); });

describe('ส่งสลิปค่าจอง', () => {
  it('ผ่าน → โหลดหน้าใหม่ แม้ล้างแคชไม่สำเร็จ · ไม่ส่งซ้ำให้ทีมงาน', async () => {
    await sendSlip();
    expect(uploads[0]).toMatch(/^u-1\/booking-77-\d+\.jpg$/);
    expect(refresh).toHaveBeenCalledOnce();
    expect(rpcs).toEqual([]);
    expect(err()).toBe('');
  });
  it('SlipOK ตรวจไม่ได้ (pending) → บอกว่าทีมงานกำลังตรวจ', async () => {
    fnRes = { data: { status: 'pending' }, error: null };
    await sendSlip();
    expect(host!.textContent).toContain('ได้รับสลิปแล้ว ทีมงานกำลังตรวจ');
  });
  it('สลิปไม่ผ่าน → แสดงเหตุผลจากระบบ ไม่ส่งต่อให้ทีมงาน', async () => {
    fnRes = { data: null, error: new FunctionsHttpError(new Response(JSON.stringify({ error: 'สลิปนี้เคยใช้ไปแล้ว' }), { status: 400 })) };
    await sendSlip();
    expect(err()).toBe('สลิปนี้เคยใช้ไปแล้ว');
    expect(rpcs).toEqual([]);
  });
  it('ระบบตรวจไม่ตอบ → ส่งไฟล์เดิมให้ทีมงานตรวจเอง', async () => {
    fnRes = { data: null, error: new FunctionsFetchError(new Error('offline')) };
    await sendSlip();
    expect(rpcs).toEqual([{ fn: 'submit_payment', args: { p_kind: 'booking_fee', p_target: 77, p_slip_path: uploads[0], p_ref: 'HS77' } }]);
    expect(host!.textContent).toContain('ทีมงานกำลังตรวจ');
  });
  it('ระบบตรวจผ่านไปแล้วแต่คำตอบหายกลางทาง → ส่งให้ทีมงานไม่ได้ ต้องโหลดสถานะจริงมาแสดง', async () => {
    fnRes = { data: null, error: new FunctionsFetchError(new Error('timeout')) };
    submitErr = { code: 'P0001', message: 'การจองนี้ไม่ได้อยู่ในสถานะรอชำระ' };
    await sendSlip();
    expect(err()).toBe('การจองนี้ไม่ได้อยู่ในสถานะรอชำระ');
    expect(refresh).toHaveBeenCalledOnce();
  });
  it('อัปโหลดสลิปไม่ได้ → บอกให้ลองใหม่ ไม่เรียกระบบตรวจ', async () => {
    upload = { error: { message: 'Failed to fetch' } };
    await sendSlip();
    expect(err()).toContain('เชื่อมต่อไม่ได้');
    expect(rpcs).toEqual([]);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('ผลตรวจที่ยังไม่จบ', () => {
  const at = new Date(Date.now() + 8 * 60_000).toISOString();

  it('ธนาคารส่งข้อมูลช้า → บอกเวลาที่ระบบจะตรวจซ้ำเอง และห้ามโอนหรือส่งซ้ำ', async () => {
    fnRes = { data: { status: 'pending', payment_id: 5, recheck_at: at }, error: null };
    await sendSlip();
    expect(text()).toContain('รอข้อมูลจากธนาคาร');
    expect(text()).toContain('ระบบจะตรวจให้อีกครั้งเองประมาณ');
    expect(text()).toContain('ไม่ต้องโอนหรือส่งสลิปซ้ำ');
    expect(host!.querySelector('input[type=file]')).toBeNull();
  });
  it('เปิดหน้าใหม่ระหว่างรอ → ข้อความเดิมจากฐานข้อมูล ไม่มี QR ให้โอนซ้ำ', async () => {
    await show({ slip: waits(at) });
    expect(text()).toContain('ระบบจะตรวจให้อีกครั้งเองประมาณ');
    expect(host!.querySelector('[data-qr]')).toBeNull();
  });
  it('หลังเวลาตรวจซ้ำ ~1 นาที หน้าโหลดผลให้เอง', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    const when = new Date(Date.now() + 8 * 60_000).toISOString();
    await act(async () => root!.render(<LangProvider lang="th"><BookingPay requestId={77} amount={90} deadline={soon()} uid="u-1" resale={false} slip={waits(when)} /></LangProvider>));
    await act(async () => { vi.advanceTimersByTime(8 * 60_000); });
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(80_000); });
    expect(refresh).toHaveBeenCalledOnce();
  });
  it('รอทีมงานตรวจ (ไม่มีเวลาตรวจซ้ำ) → ไม่โหลดหน้าเองวนไปเรื่อยๆ', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    await act(async () => root!.render(<LangProvider lang="th"><BookingPay requestId={77} amount={90} deadline={soon()} uid="u-1" resale={false} slip={waits()} /></LangProvider>));
    await act(async () => { vi.advanceTimersByTime(3_600_000); });
    expect(refresh).not.toHaveBeenCalled();
  });
  it('ทีมงานกดไม่ผ่านระหว่างที่หน้ายังขึ้นว่ากำลังตรวจ → เห็นเหตุผลและแนบใหม่ได้', async () => {
    fnRes = { data: { status: 'pending' }, error: null };
    await sendSlip();
    expect(text()).toContain('ทีมงานกำลังตรวจ');
    await show({ slip: state({ rejected: 'ยอดไม่ตรง' }) });
    expect(text()).not.toContain('ทีมงานกำลังตรวจ');
    expect(text()).toContain('สลิปใบก่อนไม่ผ่านการตรวจ');
    expect(text()).toContain('เหตุผล: ยอดไม่ตรง');
    expect(text()).toContain('รหัส HS77');
    expect(host!.querySelector('input[type=file]')).not.toBeNull();
  });
});

describe('หมดเวลาล็อกห้องแล้วแต่โอนไปแล้ว', () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  it.each([['เปิดจากหน้าการจองของฉัน', { late: true }], ['เปิดหน้าชำระค้างไว้จนหมดเวลา', {}]])('%s → ไม่มี QR มีแต่ช่องแนบสลิป', async (_n, o) => {
    await show({ ...o, deadline: past });
    expect(host!.querySelector('[data-qr]')).toBeNull();
    expect(text()).toContain('อย่าโอนใหม่');
    expect(text()).not.toContain('สแกน QR');
    expect(host!.querySelector('#slip-77')).not.toBeNull();
  });
  it('ส่งแล้วรอผล → บอกว่าห้องไม่ได้ล็อกไว้แล้ว', async () => {
    fnRes = { data: { status: 'pending', recheck_at: null }, error: null };
    await sendSlip({ late: true, deadline: past });
    expect(text()).toContain('ถ้าไม่ว่างกดขอคืนเงินเต็มจำนวนได้');
    expect(text()).not.toContain('ยังล็อกไว้ให้คุณ');
  });
  it('ส่งสลิปทันเวลา แล้วเวลาชำระหมดระหว่างรอผล → ห้องยังล็อกไว้ให้ ต้องไม่บอกว่าหมดเวลา', async () => {
    await show({ deadline: past, slip: waits(null, new Date(Date.now() - 120_000).toISOString()) });
    expect(text()).toContain('ยังล็อกไว้ให้คุณ');
    expect(text()).not.toContain('หมดเวลาล็อก');
    await show({ deadline: past, slip: waits() });
    expect(text()).toContain('หมดเวลาล็อก');
  });
  it('ยังไม่หมดเวลา → มี QR และเวลาที่เหลือ', async () => {
    await show();
    expect(host!.querySelector('[data-qr]')).not.toBeNull();
    expect(text()).toContain('ชำระภายใน');
  });
});
