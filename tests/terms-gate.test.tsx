// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';

const h = vi.hoisted(() => ({ path: '/', rpc: vi.fn(() => Promise.resolve({ error: null })) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: h.rpc }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => h.path }));

import TermsGate from '@/components/site/TermsGate';
import { ageOf } from '@/lib/age';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let host: HTMLDivElement;
const mount = async () => { await act(async () => { root.render(<TermsGate />); }); };
beforeEach(() => { h.path = '/'; h.rpc.mockClear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const pick = async (i: number, v: number) => {
  const s = host.querySelectorAll('select')[i];
  await act(async () => { s.value = String(v); s.dispatchEvent(new Event('change', { bubbles: true })); });
};
const dob = async (y: number) => { await pick(0, 1); await pick(1, 1); await pick(2, y); };
const submit = () => act(async () => { host.querySelector<HTMLButtonElement>('form > .btn')!.click(); });
const year = new Date().getFullYear();

describe('ageOf', () => {
  const now = Date.parse('2026-12-22T05:00:00Z');
  it('ครบ 20 ปีวันนี้ = 20 · พรุ่งนี้ = 19', () => {
    expect(ageOf(2006, 12, 22, now)).toBe(20);
    expect(ageOf(2006, 12, 23, now)).toBe(19);
  });
  it('ใช้วันที่ของไทย (หลังเที่ยงคืนไทย แต่ UTC ยังเป็นวันก่อน)', () => expect(ageOf(2006, 12, 22, Date.parse('2026-12-21T17:30:00Z'))).toBe(20));
  it('วันที่ไม่มีจริงหรืออนาคต = null', () => {
    expect(ageOf(2005, 2, 29, now)).toBeNull();
    expect(ageOf(2027, 1, 1, now)).toBeNull();
  });
});

describe('TermsGate', () => {
  it('อายุ 20 ปีขึ้นไป: ไม่มีช่องผู้ปกครอง แต่ต้องยอมรับเงื่อนไข', async () => {
    await mount(); await dob(year - 25);
    expect(host.querySelector('.tg-minor')).toBeNull();
    await submit();
    expect(h.rpc).not.toHaveBeenCalled();
    await act(async () => { host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click(); });
    await submit();
    expect(h.rpc).toHaveBeenCalledWith('accept_terms', { p_birth: `${year - 25}-01-01`, p_accept: true, p_guardian: false });
    expect(host.querySelector('[role=dialog]')).toBeNull();
  });
  it('ไม่ถึง 20 ปี: ต้องติ๊กความยินยอมผู้ปกครองด้วย', async () => {
    await mount(); await dob(year - 17);
    const boxes = [...host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    expect(boxes).toHaveLength(2);
    await act(async () => { boxes[1].click(); });
    await submit();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(host.querySelector('.err')?.textContent).toContain('ผู้ปกครอง');
    await act(async () => { boxes[0].click(); });
    await submit();
    expect(h.rpc).toHaveBeenCalledWith('accept_terms', expect.objectContaining({ p_guardian: true }));
  });
  it('กด ✕ ปิดได้เฉพาะหน้านั้น เปลี่ยนหน้าแล้วเด้งใหม่ และไม่ถือว่ายอมรับ', async () => {
    await mount();
    await act(async () => { host.querySelector<HTMLButtonElement>('.tg-x')!.click(); });
    expect(host.querySelector('[role=dialog]')).toBeNull();
    expect(h.rpc).not.toHaveBeenCalled();
    h.path = '/search'; await mount();
    expect(host.querySelector('[role=dialog]')).not.toBeNull();
    h.path = '/'; await mount();
    expect(host.querySelector('[role=dialog]')).not.toBeNull();
  });
  it('เปิดอ่านหน้าเงื่อนไขได้ ไม่ถูกหน้าต่างบัง', async () => { h.path = '/terms'; await mount(); expect(host.innerHTML).toBe(''); });
});

describe('migration: พาร์ทเนอร์สมัครก่อนยืนยันตัวตน + บังคับเงื่อนไขที่ฐานข้อมูล', () => {
  const sql = readFileSync('supabase/migrations/20261222000001_partner_apply_first_terms_gate.sql', 'utf8');
  it('อนุมัติตัวตนพาร์ทเนอร์ = อนุมัติใบสมัครที่ส่งมาก่อนบัตร', () => expect(sql).toMatch(/v\.kind = 'partner'[\s\S]*applied_at <= v\.submitted_at[\s\S]*admin_review_service_partner\(sp\.id, 'approve'/));
  it('บังคับก่อนจอง ลงประกาศ ยืนยันตัวตน และสมัครพาร์ทเนอร์', () => expect(sql).toContain("array['requests', 'posts', 'verifications', 'service_partners']"));
});
