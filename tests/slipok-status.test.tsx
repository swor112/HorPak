// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

let res: { data: unknown; error: Error | null };
const calls: unknown[] = [];
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ functions: { invoke: async (fn: string, o: unknown) => { calls.push([fn, o]); return res; } } }) }));

import SlipOkStatus from '@/app/(site)/admin/SlipOkStatus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let host: HTMLDivElement;
const press = async (r: typeof res) => {
  res = r;
  await act(async () => root.render(<SlipOkStatus />));
  await act(async () => { host.querySelector('button')!.click(); });
  await act(async () => { await new Promise((x) => setTimeout(x, 0)); });
  return host.textContent ?? '';
};
beforeEach(() => { calls.length = 0; vi.stubEnv('NEXT_PUBLIC_PROMPTPAY_ID', '063-034-4102'); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllEnvs(); });
const base = { promptpay: '0630344102', account: false };

describe('แอดมินตรวจการเชื่อมต่อ SlipOK', () => {
  it('ใช้ได้ → โควตาที่เหลือ วันหมดอายุ และเลขพร้อมเพย์ตรงกัน', async () => {
    const t = await press({ data: { ...base, state: 'ok', quota: 98, special: 2, over: 0, endDate: '2027-01-23' }, error: null });
    expect(calls).toEqual([['slip', { body: { action: 'status' } }]]);
    expect(t).toContain('เชื่อมต่อ SlipOK ได้แล้ว');
    expect(t).toContain('เหลือโควตา 100 สลิป · แพ็กเกจหมดอายุ 23 ม.ค. 2570');
    expect(t).toContain('ตรงกับหน้าชำระเงิน');
    expect(t).not.toContain('หมดแล้ว');
  });
  it('โควตาหมด → เตือนให้ต่อแพ็กเกจ', async () => {
    const t = await press({ data: { ...base, state: 'ok', quota: 0, special: 0, over: 12, endDate: null }, error: null });
    expect(t).toContain('โควตาในแพ็กเกจหมดแล้ว (ใช้เกินไป 12 สลิป)');
  });
  it('ยังไม่ใส่รหัส → บอกชื่อค่าที่ต้องใส่', async () => {
    const t = await press({ data: { ...base, state: 'missing', missing: ['SLIPOK_BRANCH_ID', 'SLIPOK_API_KEY'] }, error: null });
    expect(t).toContain('แล้วเพิ่ม SLIPOK_BRANCH_ID และ SLIPOK_API_KEY');
    expect(t).toContain('ทุกสลิปจะมารอทีมงานตรวจ');
  });
  it('รหัสผิดหรือ SlipOK ล่ม → บอกสาเหตุ', async () => {
    expect(await press({ data: { ...base, state: 'setup', why: 'รหัส API ของ SlipOK ไม่ถูกต้อง' }, error: null })).toContain('รหัส API ของ SlipOK ไม่ถูกต้อง');
    expect(await press({ data: { ...base, state: 'down', why: 'เชื่อมต่อ SlipOK ไม่ได้' }, error: null })).toContain('เชื่อมต่อ SlipOK ไม่ได้');
  });
  it('เลขพร้อมเพย์ที่ใช้เทียบไม่ตรงกับหน้าชำระเงิน → เตือนชัดเจน', async () => {
    const t = await press({ data: { ...base, promptpay: '0899999999', state: 'missing', missing: ['SLIPOK_API_KEY'] }, error: null });
    expect(t).toContain('เลขพร้อมเพย์ไม่ตรงกัน');
    expect(t).toContain('0630344102');
  });
  it('ไม่ใช่แอดมิน / เชื่อมต่อไม่ได้ / ฟังก์ชันรุ่นเก่า → แสดงเหตุผล ไม่ค้าง', async () => {
    expect(await press({ data: null, error: new FunctionsHttpError(new Response(JSON.stringify({ error: 'เฉพาะแอดมินที่ยืนยัน 2 ชั้นแล้ว' }), { status: 403 })) })).toContain('เฉพาะแอดมิน');
    expect(await press({ data: null, error: new FunctionsFetchError(new Error('x')) })).toContain('ตรวจการเชื่อมต่อ SlipOK');
    expect(host.querySelector('.err')!.textContent).not.toBe('');
    expect(await press({ data: { status: 'open' }, error: null })).toContain('ยังไม่ใช่เวอร์ชันล่าสุด');
  });
});
