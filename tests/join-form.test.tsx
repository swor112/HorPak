// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: () => Promise.resolve({ data: null, error: null }) }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

import JoinForm from '@/app/(site)/services/join/JoinForm';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement | null = null;
const mount = async (services: ('move' | 'clean' | 'laundry')[], idStatus?: 'none' | 'pending' | 'approved' | 'rejected') => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<JoinForm services={services} phone="" line="" idStatus={idStatus} />); });
};
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

describe('JoinForm: เลือกหมวดบริการก่อนกรอกใบสมัคร', () => {
  it('แสดงการ์ดเฉพาะบริการที่เปิดรับ และซ่อนฟอร์มจนกว่าจะเลือกหมวด', async () => {
    await mount(['move', 'laundry']);
    const cards = [...host!.querySelectorAll<HTMLButtonElement>('.who button')];
    expect(cards.map((b) => b.querySelector('b')?.textContent)).toEqual(['รับย้ายหอ', 'รับซักผ้า']);
    expect(host!.querySelector('#jN')).toBeNull();
    await act(async () => { cards[1].click(); });
    expect(cards[1].getAttribute('aria-checked')).toBe('true');
    expect(cards[1].className).toBe('on');
    expect(host!.querySelector('#jN')).not.toBeNull();
  });
  it('เปิดรับบริการเดียว: เลือกให้อัตโนมัติ เห็นฟอร์มทันที', async () => {
    await mount(['clean']);
    expect(host!.querySelector('.who button.on b')?.textContent).toBe('ทำความสะอาดห้อง');
    expect(host!.querySelector('#jN')).not.toBeNull();
  });
  it.each([['none', true], ['rejected', true], ['pending', false], ['approved', false]] as const)('ยืนยันตัวตน %s: บอกรูปที่ต้องส่งและปุ่มตรงกับสถานะ', async (st, need) => {
    await mount(['clean'], st);
    expect(!!host!.querySelector('.jf-id')).toBe(need);
    expect(host!.querySelector('.jf-go')!.textContent).toBe(need ? 'ส่งใบสมัคร แล้วไปยืนยันตัวตน' : 'ส่งใบสมัคร');
    if (need) expect(host!.querySelector('.jf-id')!.textContent).toContain('รูปถ่ายคู่บัตรประชาชน');
  });
});
