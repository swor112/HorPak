// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/* ---------- ของปลอม: ไม่ยิงเครือข่าย ไม่พึ่ง Next router ---------- */
let rpcs: { fn: string; args: Record<string, unknown> }[] = [];
let rpcError: { message: string } | null = null;
const refreshAll = vi.fn(async () => {});
const routerRefresh = vi.fn();

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    rpc: (fn: string, args: Record<string, unknown>) => { rpcs.push({ fn, args }); return Promise.resolve({ data: null, error: rpcError }); },
  }),
}));
vi.mock('@/lib/refresh-cache', () => ({ refreshAll: () => refreshAll() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: routerRefresh }) }));

import { DEFAULT_CATEGORIES } from '@/lib/services';
import ServiceAdmin, { ownerOk, partnerState, type PartnerAccount, type SignupConfig } from '@/app/(site)/admin/ServiceAdmin';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const flush = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const CLOSED: SignupConfig = { open: false, services: [], zones: [] };
const mount = async (items: PartnerAccount[] = [], signup: SignupConfig = CLOSED) => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<ServiceAdmin items={items} signup={signup} cats={DEFAULT_CATEGORIES} />); });
};
const btn = (text: string) => [...(host!.querySelector('.svc-pmodal.on') ?? host!).querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text))!;
const chk = (text: string) => [...host!.querySelectorAll('label')].find((l) => l.textContent?.trim() === text)?.querySelector<HTMLInputElement>('input[type=checkbox]') ?? null;
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); await flush(); };
const type = async (el: HTMLInputElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const errBox = () => host!.querySelector('.err')?.textContent ?? '';
const modalOpen = () => !!host!.querySelector('.svc-pmodal.on');

const row = (o: Partial<PartnerAccount> = {}): PartnerAccount => ({
  id: 7, service: 'clean', name: 'แม่บ้านพี่นุ่น', detail: 'ทำความสะอาด', price_text: '300 บาท', zones: ['ท่าขอนยาง', 'หน้าป้าย'],
  phone: '0812345678', line_id: '@nun', sort: 100, active: false, consent_at: '2026-12-01T03:00:00Z', applied_at: '2026-12-01T03:00:00Z',
  review_status: 'pending', reject_reason: null, reviewed_at: null,
  owner_id: 'u-1', verified_name: 'นุ่น ใจดี', verify_status: 'approved', banned: false, owner_phone: '0812345678', owner_line: '@nun', verified_at: '2026-11-30T03:00:00Z', shop_photo: null, work_photos: [],
  ...o,
});

beforeEach(() => { rpcs = []; rpcError = null; refreshAll.mockClear(); routerRefresh.mockClear(); });
afterEach(() => {
  act(() => root?.unmount());
  host?.remove(); root = null; host = null;
});

describe('ServiceAdmin: ไม่มีฟอร์มเพิ่มพาร์ทเนอร์เองแล้ว', () => {
  it('ไม่มีปุ่ม "เพิ่มพาร์ทเนอร์" และบอกให้พาร์ทเนอร์สมัครเองที่ /services/join', async () => {
    await mount();
    expect([...host!.querySelectorAll('button')].some((b) => b.textContent?.includes('เพิ่มพาร์ทเนอร์'))).toBe(false);
    expect(host!.textContent).toContain('/services/join');
  });
});

describe('ServiceAdmin: ตั้งค่ารับสมัคร', () => {
  it('เปิดรับสมัคร + ปิดบริการซักผ้า + ปิดโซนขามเรียง → บันทึกครั้งเดียว', async () => {
    await mount();
    expect(btn('บันทึกการตั้งค่า').disabled).toBe(true); // ยังไม่เปลี่ยนอะไร
    await click(btn('เปิดรับสมัคร'));
    await click(chk('รับซักผ้า')!);
    await click(chk('ขามเรียง')!);
    await click(btn('บันทึกการตั้งค่า'));
    expect(rpcs).toEqual([{ fn: 'admin_set_partner_signup', args: { p_open: true, p_services_closed: ['laundry'], p_zones_closed: ['ขามเรียง'] } }]);
    expect(refreshAll).toHaveBeenCalledTimes(1);
    expect(routerRefresh).toHaveBeenCalledTimes(1);
  });

  it('"ปิดทั้งเขต" ปิดทุกโซนของเขตนั้น', async () => {
    await mount([], { open: true, services: [], zones: [] });
    await click(btn('ปิดทั้งเขต')); // เขตแรก = อำเภอเมือง
    await click(btn('บันทึกการตั้งค่า'));
    expect(rpcs[0].args.p_zones_closed).toEqual(['ราชภัฏ', 'เทคนิค', 'อาชีว']);
  });

  it('เปิดรับแต่ปิดทุกบริการ → ไม่บันทึก และเตือน', async () => {
    await mount([], { open: true, services: ['move', 'clean', 'moto_repair'], zones: [] });
    await click(chk('รับซักผ้า')!);
    await click(btn('บันทึกการตั้งค่า'));
    expect(rpcs).toHaveLength(0);
    expect(errBox()).toContain('อย่างน้อย 1 บริการ');
  });

  it('ปิดรับสมัคร → ส่ง p_open false · error แล้วไม่รีเฟรช', async () => {
    rpcError = { message: 'เฉพาะแอดมิน' };
    await mount([], { open: true, services: [], zones: [] });
    await click(btn('ปิดรับสมัคร'));
    await click(btn('บันทึกการตั้งค่า'));
    expect(rpcs[0].args).toMatchObject({ p_open: false });
    expect(errBox()).toContain('เฉพาะแอดมิน');
    expect(refreshAll).not.toHaveBeenCalled();
  });
});

describe('ServiceAdmin: ตรวจสอบข้อมูลการสมัคร', () => {
  it('มีใบสมัครรอตรวจ → เปิดหน้ามาที่หมวด "รอตรวจ" และนับจำนวน', async () => {
    await mount([row(), row({ id: 8, name: 'ขนย้ายพี่เอก', service: 'move', review_status: 'approved', active: true })]);
    expect(host!.textContent).toContain('รอตรวจ 1');
    expect(host!.querySelectorAll('.svc-partners tbody tr')).toHaveLength(1);
    await click(btn('ทั้งหมด'));
    expect(host!.querySelectorAll('.svc-partners tbody tr')).toHaveLength(2);
  });

  it('กด "ตรวจสอบข้อมูล" → เห็นข้อมูลใบสมัครและบัญชี แล้วอนุมัติได้', async () => {
    await mount([row()]);
    await click(btn('ตรวจสอบข้อมูล'));
    expect(modalOpen()).toBe(true);
    const m = host!.querySelector('.svc-pmodal')!.textContent!;
    expect(m).toContain('นุ่น ใจดี');
    expect(m).toContain('ท่าขอนยาง, หน้าป้าย');
    expect(m).toContain('@nun');
    await click(btn('อนุมัติ'));
    expect(rpcs).toEqual([{ fn: 'admin_review_service_partner', args: { p_id: 7, p_action: 'approve', p_reason: null } }]);
    expect(modalOpen()).toBe(false);
  });

  it('เจ้าของยังไม่ยืนยันตัวตน → ปุ่มอนุมัติกดไม่ได้ และมีลิงก์ไปดูการยืนยันตัวตน', async () => {
    await mount([row({ verify_status: 'pending' })]);
    await click(btn('ตรวจสอบข้อมูล'));
    expect(btn('อนุมัติ').disabled).toBe(true);
    expect(host!.querySelector('a[href="/admin?tab=verify"]')).not.toBeNull();
  });

  it('ไม่อนุมัติต้องมีเหตุผล · ใส่แล้วส่งเหตุผลไปด้วย', async () => {
    await mount([row()]);
    await click(btn('ตรวจสอบข้อมูล'));
    await click(btn('ไม่อนุมัติ'));
    expect(rpcs).toHaveLength(0);
    expect(errBox()).toContain('เหตุผล');
    await type(host!.querySelector<HTMLInputElement>('#svR')!, ' เบอร์โทรติดต่อไม่ได้ ');
    await click(btn('ไม่อนุมัติ'));
    expect(rpcs[0]).toEqual({ fn: 'admin_review_service_partner', args: { p_id: 7, p_action: 'reject', p_reason: 'เบอร์โทรติดต่อไม่ได้' } });
  });

  const put = (id: string, v: string) => type(host!.querySelector<HTMLInputElement>(id)!, v);
  it('แก้ไขข้อมูล: เบอร์ LINE Facebook ราคา ชื่อ โซน บันทึกครั้งเดียว แล้วกลับหน้าดูข้อมูล', async () => {
    await mount([row()]);
    await click(btn('ตรวจสอบข้อมูล'));
    await click(btn('แก้ไขข้อมูล'));
    await put('#peT', ' 0899999999 '); await put('#peL', '@new'); await put('#peF', 'facebook.com/nunclean?ref=share'); await put('#peP', '400'); await put('#peN', 'ร้านใหม่');
    await click([...host!.querySelectorAll<HTMLInputElement>('.svc-edit input[type=checkbox]')].find((x) => x.parentElement!.textContent!.trim() === 'หน้าป้าย')!);
    await click(btn('บันทึกข้อมูล'));
    expect(rpcs).toEqual([{ fn: 'admin_edit_service_partner', args: { p_id: 7, p_service: 'clean', p_name: 'ร้านใหม่', p_detail: 'ทำความสะอาด', p_price: '400', p_zones: ['ท่าขอนยาง'], p_phone: '0899999999', p_line: '@new', p_facebook: 'https://www.facebook.com/nunclean' } }]);
    expect(refreshAll).toHaveBeenCalledTimes(1);
    expect(host!.querySelector('.svc-edit')).toBeNull();
  });
  it('แก้ไขข้อมูล: ลิงก์ Facebook ปลอม หรือไม่มีทั้งเบอร์และ LINE → ไม่บันทึก · ฐานข้อมูลปฏิเสธ → ฟอร์มยังอยู่', async () => {
    await mount([row()]);
    await click(btn('ตรวจสอบข้อมูล'));
    await click(btn('แก้ไขข้อมูล'));
    await put('#peF', 'https://evil.example/x');
    await click(btn('บันทึกข้อมูล'));
    expect(errBox()).toContain('Facebook');
    await put('#peF', ''); await put('#peT', ''); await put('#peL', '');
    await click(btn('บันทึกข้อมูล'));
    expect(errBox()).toContain('เบอร์โทรหรือ LINE');
    expect(rpcs).toHaveLength(0);
    rpcError = { message: 'เบอร์โทรไม่ถูกต้อง' };
    await put('#peT', '12');
    await click(btn('บันทึกข้อมูล'));
    expect(errBox()).toContain('เบอร์โทรไม่ถูกต้อง');
    expect(host!.querySelector('.svc-edit')).not.toBeNull();
  });

  it('เบอร์ที่แสดงไม่ตรงกับเบอร์ในบัญชี → เตือน', async () => {
    await mount([row({ phone: '0899999999' })]);
    await click(btn('ตรวจสอบข้อมูล'));
    expect(host!.textContent).toContain('ไม่ตรงกับเบอร์ที่แสดง');
  });

  it('อนุมัติแล้วและแสดงอยู่ → ซ่อนได้', async () => {
    await mount([row({ review_status: 'approved', active: true })]);
    await click(btn('ตรวจสอบข้อมูล'));
    await click(btn('ซ่อนจากหน้าเว็บ'));
    expect(rpcs[0].args).toMatchObject({ p_action: 'hide' });
  });

  it('อนุมัติแล้วแต่ซ่อนอยู่ และบัญชีถูกระงับ → แสดงไม่ได้', async () => {
    await mount([row({ review_status: 'approved', active: false, banned: true })]);
    await click(btn('ตรวจสอบข้อมูล'));
    expect(btn('แสดงที่หน้าเว็บ').disabled).toBe(true);
  });

  it('ลบ → ถามยืนยัน แล้วเรียก admin_delete_service_partner', async () => {
    const conf = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await mount([row()]);
    await click(btn('ตรวจสอบข้อมูล'));
    await click(btn('ลบรายการนี้'));
    expect(conf).toHaveBeenCalled();
    expect(rpcs).toEqual([{ fn: 'admin_delete_service_partner', args: { p_id: 7 } }]);
    conf.mockRestore();
  });
});

describe('ServiceAdmin: helper', () => {
  it('ownerOk ต้องมีบัญชี ยืนยันผ่าน และไม่ถูกระงับ', () => {
    expect(ownerOk(row())).toBe(true);
    expect(ownerOk(row({ owner_id: null }))).toBe(false);
    expect(ownerOk(row({ verify_status: 'pending' }))).toBe(false);
    expect(ownerOk(row({ banned: true }))).toBe(false);
  });
  it('partnerState', () => {
    expect(partnerState(row()).label).toBe('รอตรวจใบสมัคร');
    expect(partnerState(row({ verify_status: 'pending' })).label).toBe('รอตรวจบัตร');
    expect(partnerState(row({ verify_status: 'none' })).label).toBe('รอผู้สมัครส่งบัตร');
    expect(partnerState(row({ review_status: 'rejected' })).label).toBe('ไม่อนุมัติ');
    expect(partnerState(row({ review_status: 'approved', active: true })).label).toBe('แสดงอยู่');
    expect(partnerState(row({ review_status: 'approved', active: false })).label).toBe('ซ่อนอยู่');
  });
});
