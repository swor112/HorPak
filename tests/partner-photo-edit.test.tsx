// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

let calls: [string, unknown][] = [];
let rpcRes: { data: unknown; error: { message: string } | null };
const refresh = vi.fn();
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({
  rpc: async (fn: string, args: unknown) => { calls.push([fn, args]); return rpcRes; },
  storage: { from: () => ({
    upload: async (p: string) => { calls.push(['upload', p]); return { error: null }; },
    remove: async (p: string[]) => { calls.push(['remove', p]); return { data: p, error: null }; },
  }) },
}) }));
vi.mock('@/lib/refresh-cache', () => ({ refreshServices: async () => {} }));
vi.mock('@/lib/image', () => ({ cleanRoomPhotos: async (f: File[]) => f }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
import PartnerPhotoEdit from '@/components/site/PartnerPhotoEdit';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let host: HTMLDivElement;
const mount = async (p: { shop?: string | null; work?: string[]; admin?: boolean }) => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<PartnerPhotoEdit id={7} name="ร้าน" shop={p.shop ?? null} work={p.work ?? []} folder="own" admin={p.admin} />));
};
const choose = async (i: number, n: number) => {
  const el = host.querySelectorAll<HTMLInputElement>('input[type=file]')[i];
  Object.defineProperty(el, 'files', { value: Array.from({ length: n }, (_, k) => new File(['x'], `${k}.jpg`)), configurable: true });
  await act(async () => { el.dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 0)); });
};
beforeEach(() => { calls = []; rpcRes = { data: null, error: null }; refresh.mockClear(); vi.spyOn(Date, 'now').mockReturnValue(1734567890123); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it('ยังไม่มีรูป: เพิ่มหน้าร้านได้ ไฟล์อยู่ในโฟลเดอร์เจ้าของร้าน แม้แอดมินเป็นคนเพิ่ม', async () => {
  await mount({ admin: true });
  await choose(0, 1);
  const path = 'own/partner-1734567890123-0.jpg';
  expect(calls).toEqual([['upload', path], ['add_partner_photo', { p_id: 7, p_slot: 'shop', p_path: path }]]);
  expect(refresh).toHaveBeenCalledTimes(1);
});
it('เปลี่ยนหน้าร้าน: ลบไฟล์เดิมที่ฐานข้อมูลคืนมา', async () => {
  rpcRes = { data: 'own/old.jpg', error: null };
  await mount({ shop: 'own/old.jpg' });
  await choose(0, 1);
  expect(calls.at(-1)).toEqual(['remove', ['own/old.jpg']]);
});
it('ผลงานเกินจำนวน: ใช้เท่าที่เหลือและเตือน · ครบ 4 ไม่มีปุ่มเพิ่ม', async () => {
  await mount({ work: ['a', 'b', 'c'] });
  await choose(1, 3);
  expect(calls.filter(([f]) => f === 'add_partner_photo')).toHaveLength(1);
  expect(host.querySelector('.err')!.textContent).toContain('ไม่เกิน 4');
  await act(async () => root.render(<PartnerPhotoEdit id={7} name="ร้าน" shop={null} work={['a', 'b', 'c', 'd']} folder="own" />));
  expect(host.querySelectorAll('input[type=file]')).toHaveLength(1);
});
it('ฐานข้อมูลปฏิเสธ: ลบไฟล์ที่เพิ่งอัปโหลด และบอกเหตุผล', async () => {
  rpcRes = { data: null, error: { message: 'บัญชีถูกระงับ' } };
  await mount({});
  await choose(1, 1);
  expect(calls.at(-1)).toEqual(['remove', ['own/partner-1734567890123-0.jpg']]);
  expect(host.querySelector('.err')!.textContent).toContain('บัญชีถูกระงับ');
  expect(refresh).not.toHaveBeenCalled();
});
it.each([[true, 'admin_remove_partner_photo'], [false, 'remove_my_partner_photo']])('เอารูปออก: admin=%s เรียก %s แล้วลบไฟล์', async (admin, fn) => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await mount({ work: ['own/a.jpg'], admin });
  await act(async () => { host.querySelector<HTMLButtonElement>('.linkbtn')!.click(); await new Promise((r) => setTimeout(r, 0)); });
  expect(calls).toEqual([[fn, { p_id: 7, p_path: 'own/a.jpg' }], ['remove', ['own/a.jpg']]]);
});
