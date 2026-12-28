// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/refresh-cache', () => ({ refreshAll: async () => {} }));
vi.mock('@/components/site/LangProvider', () => ({ useT: () => ({ lang: 'th', t: (th: string) => th }) }));

import DisputeCard, { type AdminDispute } from '@/app/(site)/admin/DisputeCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const base: AdminDispute = {
  id: 7, kind: 'other', status: 'investigating', detail: 'ติดต่อเจ้าของหอไม่ได้', admin_note: null, refund_amount: null, refund_ref: null, refund_reason: null,
  opened_by: 'u1', created_at: '2026-12-28T11:46:00Z',
  payments: { id: 1, kind: 'booking_fee', amount: 75, ref: 'SLIPREF001', slip_path: 'a/b.jpg', slip_purged_at: null, refunded_amount: 0, reviewed_at: '2026-12-28T11:34:00Z', post_id: null,
    requests: { nickname: 'เอ', discount_code: 'HS35A1B2', rooms: { room_no: '102', posts: { id: 22, kind: 'resale', dorm_name: 'หอทดสอบ', poster_name: 'บี' } } } },
};
const who = { nickname: 'เอ', verified_name: null, phone: '0800000000', line_id: 'a-line' };
const show = async (d: AdminDispute, w: typeof who | null = who) => { await act(async () => root.render(<DisputeCard d={d} who={w} />)); return host.textContent ?? ''; };
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label);

describe('การ์ดข้อพิพาทของแอดมิน', () => {
  it('ข้อมูลครบ และรหัสการจองลิงก์ไปค้นหาที่แท็บการจอง', async () => {
    const t = await show(base);
    for (const x of ['เรื่องที่ 7', 'ติดต่อเจ้าของหอไม่ได้', '0800000000', 'HS35A1B2', 'หอทดสอบ', '75 บาท', 'SLIPREF001']) expect(t).toContain(x);
    expect(host.querySelector('a[href="/admin?tab=bookings&q=HS35A1B2"]')).toBeTruthy();
    expect(button('ดูสลิป')).toBeTruthy();
  });
  it('กดคืนเงิน → อธิบายเลขอ้างอิง และยังบันทึกไม่ได้จนกว่าจะกรอก', async () => {
    await show(base);
    await act(async () => { button('คืนเงิน')!.click(); });
    expect(host.textContent).toContain('บนสลิปที่โอนคืนลูกค้า');
    expect((button('บันทึกว่าคืนเงินแล้ว') as HTMLButtonElement).disabled).toBe(true);
  });
  it('ปิดเรื่องแล้วไม่มีปุ่มจัดการ แต่ยังเห็นเลขอ้างอิงคืนเงิน', async () => {
    const t = await show({ ...base, status: 'refunded', refund_ref: 'BACK999' });
    expect(t).toContain('BACK999');
    expect(button('คืนเงิน')).toBeUndefined();
  });
  it('ไม่มีรายการชำระหรือบัญชีถูกลบ ก็ไม่พัง', async () => {
    const t = await show({ ...base, payments: null, opened_by: null }, null);
    expect(t).toContain('ไม่พบรายการชำระ'); expect(t).toContain('บัญชีถูกลบแล้ว');
  });
  it('ขอเงินคืน: เห็นบัญชีรับเงินคืน · ไม่มีเลขให้ถามทางแชต', async () => {
    const t = await show({ ...base, kind: 'refund', refund_bank: 'kbank', refund_account: '1234567890', refund_name: 'เอ บี' });
    expect(t).toContain('กสิกรไทย 1234567890'); expect(t).toContain('ชื่อบัญชี เอ บี');
    expect(await show({ ...base, kind: 'refund' })).toContain('ถามทางแชตได้');
  });
});
