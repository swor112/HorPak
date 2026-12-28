// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const rpc = vi.fn(async (..._a: unknown[]) => ({ data: null, error: null }));
const upload = vi.fn(async (..._a: unknown[]) => ({ error: null as { message: string } | null }));
const sb = { rpc, storage: { from: () => ({ upload, createSignedUrl: async (p: string) => ({ data: { signedUrl: `https://x.test/${p}` } }) }) } };
vi.mock('@/lib/image', async (orig) => ({ ...(await orig<typeof import('@/lib/image')>()), cleanSlip: async (f: File) => f }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => sb }));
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
  const pick = async () => {
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'slip.png', { type: 'image/png' })] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  };
  it('กดคืนเงิน → ต้องแนบสลิปก่อน แล้วอัปโหลดเข้าโฟลเดอร์ลูกค้าและบันทึกโดยไม่ต้องพิมพ์เลข', async () => {
    URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {}; window.confirm = () => true;
    await show(base);
    await act(async () => { button('คืนเงิน')!.click(); });
    expect(host.textContent).not.toContain('เลขอ้างอิงการโอน');
    expect((button('บันทึกว่าคืนเงินแล้ว') as HTMLButtonElement).disabled).toBe(true);
    await pick();
    await act(async () => { button('บันทึกว่าคืนเงินแล้ว')!.click(); await new Promise((r) => setTimeout(r, 10)); });
    const path = upload.mock.calls[0][0] as string;
    expect(path).toMatch(/^u1\/staff-[0-9]{13}-[a-z0-9]{6,12}\.jpg$/);
    expect(rpc).toHaveBeenCalledWith('admin_update_dispute', { p_id: 7, p_status: 'refunded', p_note: '', p_refund_amount: 75, p_refund_slip: path });
  });
  it('อัปโหลดสลิปไม่สำเร็จ → ไม่บันทึกว่าคืนเงินแล้ว', async () => {
    rpc.mockClear(); upload.mockResolvedValueOnce({ error: { message: 'x' } });
    await show(base);
    await act(async () => { button('คืนเงิน')!.click(); }); await pick();
    await act(async () => { button('บันทึกว่าคืนเงินแล้ว')!.click(); await new Promise((r) => setTimeout(r, 10)); });
    expect(rpc).not.toHaveBeenCalled(); expect(host.textContent).toContain('แนบไฟล์ไม่สำเร็จ');
  });
  it('บัญชีผู้แจ้งถูกลบแล้ว → ใช้เลขอ้างอิงแทน', async () => {
    await show({ ...base, opened_by: null }, null);
    await act(async () => { button('คืนเงิน')!.click(); });
    expect(host.querySelector('input[type=file]')).toBeNull(); expect(host.textContent).toContain('เลขอ้างอิงการโอน');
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
