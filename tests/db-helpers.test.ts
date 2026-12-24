import { describe, expect, it } from 'vitest';
import { AuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import { isUuid, must, rowId } from '@/lib/db';
import { holdPassed } from '@/lib/no-contact';
import { SUPPORT_MAX, supportThread } from '@/lib/support';
import { currentUser } from '@/lib/supabase/current-user';
import { myBookings } from '@/lib/bookings';
import { pickRows, type FakeMsg, type Ops } from './helpers/support-rows';

describe('must: อ่านไม่สำเร็จต้อง throw ไม่ใช่ได้ค่าว่าง', () => {
  it('สำเร็จ → คืน data ตามเดิม (รวม null และรายการว่าง)', () => {
    expect(must({ data: [1], error: null })).toEqual([1]);
    expect(must({ data: [], error: null })).toEqual([]);
    expect(must({ data: null, error: null })).toBeNull();
  });
  it('error เป็น object จากฐานข้อมูล → Error ที่มีข้อความเดิม', () => {
    expect(() => must({ data: null, error: { message: 'canceling statement due to statement timeout' } })).toThrow('statement timeout');
    expect(() => must({ data: null, error: {} })).toThrow('database error');
  });
  it('error เป็น Error อยู่แล้ว → โยนตัวเดิม', () => {
    const e = new TypeError('Failed to fetch');
    try { must({ data: null, error: e }); expect.unreachable(); } catch (x) { expect(x).toBe(e); }
  });
});

describe('rowId: เลขรายการจากลิงก์', () => {
  it.each([['1', 1], ['22', 22], ['999999999999999', 999999999999999]])('%s → %s', (v, n) => expect(rowId(v)).toBe(n));
  it.each(['', '0', '-1', '1.5', '1e3', ' 1', '1 ', '0x10', '๒๒', 'abc', '1;drop', '9999999999999999', '99999999999999999999', null, undefined])('%s → null', (v) => expect(rowId(v)).toBeNull());
});

describe('isUuid: รหัสผู้ใช้จากลิงก์', () => {
  it('รหัสจริง (ตัวเล็ก/ใหญ่)', () => {
    expect(isUuid('0f8fad5b-d9cb-469f-a165-70867728950e')).toBe(true);
    expect(isUuid('0F8FAD5B-D9CB-469F-A165-70867728950E')).toBe(true);
  });
  it.each(['', 'abc', '0f8fad5b-d9cb-469f-a165-70867728950', ' 0f8fad5b-d9cb-469f-a165-70867728950e', '0f8fad5bd9cb469fa16570867728950e', '0f8fad5b-d9cb-469f-a165-70867728950e;x', '%00', null, undefined])('%s → ไม่ใช่', (v) => expect(isUuid(v)).toBe(false));
  it('พารามิเตอร์ซ้ำในลิงก์ (?u=a&u=b ได้เป็นรายการ) → ไม่ใช่', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    expect(isUuid([id, id] as unknown as string)).toBe(false);
    expect(rowId(['1', '2'] as unknown as string)).toBeNull();
  });
});

describe('holdPassed: ครบเวลาติดจอง', () => {
  const at = '2026-12-20T00:00:00Z', t0 = Date.parse(at), H = 3_600_000;
  it('ก่อนครบ 72 ชม. 1 มิลลิวินาที = ยัง · ครบพอดี = ครบ', () => {
    expect(holdPassed(at, 72, t0 + 72 * H - 1)).toBe(false);
    expect(holdPassed(at, 72, t0 + 72 * H)).toBe(true);
  });
  it('ห้องไม่มีเวลาติดจอง (เปิดรอบใหม่แล้ว) → ยังไม่ครบ', () => {
    expect(holdPassed(null, 72)).toBe(false);
    expect(holdPassed(undefined, 72)).toBe(false);
  });
});

const fakeTable = (rows: FakeMsg[], error: { message: string } | null = null) => {
  const ops: Ops = [];
  const b: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(error ? { data: null, error } : { data: pickRows(rows, ops), error: null }).then(ok) };
  for (const k of ['select', 'eq', 'gt', 'order', 'limit']) b[k] = (...a: unknown[]) => { ops.push([k, ...a]); return b; };
  return { ops, sb: { from: () => b } as unknown as SupabaseClient };
};
describe('supportThread: แชทยาวเกินที่ฐานข้อมูลส่งให้ ต้องเห็นข้อความล่าสุด', () => {
  const rows: FakeMsg[] = Array.from({ length: 1205 }, (_, i) => ({ id: i + 1, from_admin: false, body: `m${i + 1}`, created_at: new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString() }));
  it(`1,205 ข้อความ → ได้ ${SUPPORT_MAX} ข้อความล่าสุด เรียงเก่า → ใหม่`, async () => {
    const out = await supportThread(fakeTable(rows).sb, 'u-1');
    expect(out).toHaveLength(SUPPORT_MAX);
    expect(out[0].id).toBe(1205 - SUPPORT_MAX + 1);
    expect(out.at(-1)!.id).toBe(1205);
  });
  it('ข้อความเวลาเดียวกัน เรียงตามเลขรายการ', async () => {
    const same = [3, 1, 2].map((id) => ({ ...rows[0], id }));
    expect((await supportThread(fakeTable(same).sb, 'u-1')).map((m) => m.id)).toEqual([1, 2, 3]);
  });
  it('อ่านเฉพาะแชทของคนนั้น · อ่านไม่ได้ = throw', async () => {
    const f = fakeTable(rows);
    await supportThread(f.sb, 'u-9');
    expect(f.ops).toContainEqual(['eq', 'user_id', 'u-9']);
    await expect(supportThread(fakeTable([], { message: 'timeout' }).sb, 'u-1')).rejects.toThrow('timeout');
  });
});

describe('currentUser: เน็ตหลุดต้องไม่นับว่าออกจากระบบ', () => {
  const sb = (user: unknown, error: unknown) => ({ auth: { getUser: async () => ({ data: { user }, error }) } }) as unknown as SupabaseClient;
  it('ล็อกอินอยู่ → ผู้ใช้ · ไม่ได้ล็อกอิน → null', async () => {
    expect(await currentUser(sb({ id: 'u-1' }, null))).toEqual({ id: 'u-1' });
    expect(await currentUser(sb(null, null))).toBeNull();
    expect(await currentUser(sb(null, Object.assign(new Error('Auth session missing!'), { name: 'AuthSessionMissingError' })))).toBeNull();
  });
  it('ระบบบัญชีไม่ตอบ → throw', async () => {
    await expect(currentUser(sb(null, new AuthRetryableFetchError('Failed to fetch', 0)))).rejects.toThrow('Failed to fetch');
  });
});

describe('myBookings', () => {
  const sb = (r: unknown, seen: unknown[]) => ({ rpc: async (...a: unknown[]) => { seen.push(a); return r; } }) as unknown as SupabaseClient;
  it('ส่งสถานะที่ขอ · ไม่มีการจอง = รายการว่าง · อ่านไม่ได้ = throw', async () => {
    const seen: unknown[] = [];
    expect(await myBookings(sb({ data: null, error: null }, seen))).toEqual([]);
    await myBookings(sb({ data: [], error: null }, seen), 'done');
    expect(seen).toEqual([['my_bookings', { p_status: null }], ['my_bookings', { p_status: 'done' }]]);
    await expect(myBookings(sb({ data: null, error: { message: 'boom' } }, []))).rejects.toThrow('boom');
  });
});
