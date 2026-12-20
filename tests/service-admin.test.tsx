// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ServicePartner } from '@/lib/services';

/* ---------- ของปลอม: ไม่ยิงเครือข่าย ไม่พึ่ง Next router / server action ---------- */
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

import ServiceAdmin, { ownerOk, type PartnerOwner } from '@/app/(site)/admin/ServiceAdmin';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const flush = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
/** เจ้าของบัญชีที่ยืนยันตัวตนแล้ว (ค่าตั้งต้นของแถวทดสอบ) */
const OK = (partner_id = 7, o: Partial<PartnerOwner> = {}): PartnerOwner => ({ partner_id, owner_id: 'u-1', verified_name: 'นุ่น ใจดี', verify_status: 'approved', banned: false, ...o });
const mount = async (items: ServicePartner[] = [], owners: PartnerOwner[] = items.map((i) => OK(i.id)), signupOpen = false) => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<ServiceAdmin items={items} owners={owners} signupOpen={signupOpen} />); });
};
const $ = <T extends Element = HTMLElement>(s: string) => host!.querySelector<T>(s);
const btn = (text: string) => [...host!.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
/** checkbox ที่อยู่ใน label ซึ่งมีข้อความนี้ */
const chk = (text: string) => [...host!.querySelectorAll('label')].find((l) => l.textContent?.includes(text))?.querySelector<HTMLInputElement>('input[type=checkbox]') ?? null;
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); await flush(); };
const type = async (el: HTMLInputElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const errBox = () => $('.err')?.textContent ?? '';

const row = (o: Partial<ServicePartner> = {}): ServicePartner => ({
  id: 7, service: 'clean', name: 'แม่บ้านพี่นุ่น', detail: 'ทำความสะอาด', price_text: '300 บาท', zones: ['ท่าขอนยาง', 'หน้าป้าย'],
  phone: '0812345678', line_id: '@nun', sort: 5, active: false, consent_at: null, ...o,
});

beforeEach(() => { rpcs = []; rpcError = null; refreshAll.mockClear(); routerRefresh.mockClear(); });
afterEach(() => {
  act(() => root?.unmount());
  host?.remove(); root = null; host = null;
});

describe('ServiceAdmin: เพิ่มพาร์ทเนอร์', () => {
  it('ติ๊กยินยอม + เลือก 2 โซน → เรียก admin_save_service_partner ด้วย p_consent true, โซนที่เลือก · ค่าตั้งต้นซ่อนไว้ (p_active false)', async () => {
    await mount();
    expect(chk('เปิดแสดง')!.checked).toBe(false);
    await type($<HTMLInputElement>('#svN')!, 'ขนย้ายพี่เอก');
    await click(chk('ราชภัฏ')!);
    await click(chk('ขามเรียง')!);
    await click(chk('ยินยอม')!);
    await click(btn('เพิ่มพาร์ทเนอร์'));
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0].fn).toBe('admin_save_service_partner');
    expect(rpcs[0].args).toMatchObject({
      p_id: null, p_service: 'move', p_name: 'ขนย้ายพี่เอก', p_zones: ['ราชภัฏ', 'ขามเรียง'], p_active: false, p_consent: true, p_sort: 100,
    });
    expect(refreshAll).toHaveBeenCalledTimes(1);
    // ล้างฟอร์มหลังบันทึกสำเร็จ
    expect($<HTMLInputElement>('#svN')!.value).toBe('');
    expect(chk('ยินยอม')!.checked).toBe(false);
  });

  it('"เลือกทั้งเขต" ส่งครบทุกโซนของเขตนั้น', async () => {
    await mount();
    await type($<HTMLInputElement>('#svN')!, 'ซักอบพับ');
    await click(btn('เลือกทั้งเขต')); // ปุ่มแรก = เขตอำเภอเมือง
    await click(chk('ยินยอม')!);
    await click(btn('เพิ่มพาร์ทเนอร์'));
    expect(rpcs[0].args.p_zones).toEqual(['ราชภัฏ', 'เทคนิค', 'อาชีว']);
  });

  it('ไม่เลือกโซน → ไม่เรียก rpc และขึ้นข้อความให้เลือกโซน', async () => {
    await mount();
    await type($<HTMLInputElement>('#svN')!, 'ขนย้ายพี่เอก');
    await click(chk('ยินยอม')!);
    await click(btn('เพิ่มพาร์ทเนอร์'));
    expect(rpcs).toHaveLength(0);
    expect(errBox()).toContain('เลือกโซน');
  });

  it('เปิดแสดงแต่ไม่ติ๊กยินยอม → ไม่เรียก rpc และขึ้นข้อความเรื่องความยินยอม', async () => {
    await mount();
    await type($<HTMLInputElement>('#svN')!, 'ขนย้ายพี่เอก');
    await click(chk('ราชภัฏ')!);
    await click(chk('เปิดแสดง')!);
    await click(btn('เพิ่มพาร์ทเนอร์'));
    expect(rpcs).toHaveLength(0);
    expect(errBox()).toContain('ความยินยอม');
  });

  it('ไม่ยินยอม และไม่เปิดแสดง → บันทึกแบบซ่อนได้ (p_active false, p_consent false)', async () => {
    await mount();
    await type($<HTMLInputElement>('#svN')!, 'ขนย้ายพี่เอก');
    await click(chk('ราชภัฏ')!);
    await click(btn('เพิ่มพาร์ทเนอร์'));
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0].args).toMatchObject({ p_active: false, p_consent: false, p_zones: ['ราชภัฏ'] });
  });

  it('rpc error → แสดงข้อความ ไม่ล้างแคช ไม่ล้างฟอร์ม', async () => {
    rpcError = { message: 'เบอร์โทรไม่ถูกต้อง' };
    await mount();
    await type($<HTMLInputElement>('#svN')!, 'ขนย้ายพี่เอก');
    await click(chk('ราชภัฏ')!);
    await click(chk('ยินยอม')!);
    await click(btn('เพิ่มพาร์ทเนอร์'));
    expect(errBox()).toContain('เบอร์โทรไม่ถูกต้อง');
    expect(refreshAll).not.toHaveBeenCalled();
    expect($<HTMLInputElement>('#svN')!.value).toBe('ขนย้ายพี่เอก');
  });
});

describe('ServiceAdmin: ปุ่มสลับแสดง/ซ่อนในตาราง', () => {
  it('แถวที่ซ่อนและยังไม่ยินยอม → กด "ซ่อน" แล้วไม่เรียก rpc และบอกให้ไปติ๊กยินยอม', async () => {
    await mount([row({ active: false, consent_at: null })]);
    await click(btn('ซ่อน'));
    expect(rpcs).toHaveLength(0);
    expect(errBox()).toContain('ยังไม่มีความยินยอม');
  });

  it('แถวที่ยินยอมแล้ว → เปิดแสดงด้วย p_consent true และส่งข้อมูลเดิมครบ', async () => {
    await mount([row({ active: false, consent_at: '2026-12-01T03:00:00Z' })]);
    await click(btn('ซ่อน'));
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0]).toEqual({
      fn: 'admin_save_service_partner',
      args: {
        p_id: 7, p_service: 'clean', p_name: 'แม่บ้านพี่นุ่น', p_detail: 'ทำความสะอาด', p_price: '300 บาท', p_zones: ['ท่าขอนยาง', 'หน้าป้าย'],
        p_phone: '0812345678', p_line: '@nun', p_sort: 5, p_active: true, p_consent: true,
      },
    });
  });

  it('แถวที่แสดงอยู่ (ไม่มี consent_at) → ซ่อนได้ ส่ง p_active false และ p_consent false ตามค่าเดิม', async () => {
    await mount([row({ active: true, consent_at: null })]);
    await click(btn('แสดงอยู่'));
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0].args).toMatchObject({ p_id: 7, p_active: false, p_consent: false });
  });

  it('แถวที่แสดงอยู่และยินยอมแล้ว → ซ่อนโดยคง p_consent true', async () => {
    await mount([row({ active: true, consent_at: '2026-12-01T03:00:00Z' })]);
    await click(btn('แสดงอยู่'));
    expect(rpcs[0].args).toMatchObject({ p_id: 7, p_active: false, p_consent: true });
  });
});

describe('ServiceAdmin: ต้องยืนยันตัวตนก่อนเปิดแสดง', () => {
  it('ownerOk: ต้องมีบัญชี ยืนยันผ่าน และไม่ถูกระงับ', () => {
    expect(ownerOk(OK())).toBe(true);
    expect(ownerOk(undefined)).toBe(false);
    expect(ownerOk(OK(7, { owner_id: null }))).toBe(false);
    expect(ownerOk(OK(7, { verify_status: 'pending' }))).toBe(false);
    expect(ownerOk(OK(7, { verify_status: null }))).toBe(false);
    expect(ownerOk(OK(7, { banned: true }))).toBe(false);
  });

  it.each([
    [OK(7, { owner_id: null }), 'แอดมินเพิ่มเอง'],
    [OK(7, { verify_status: 'pending' }), 'รอตรวจยืนยันตัวตน'],
    [OK(7, { verify_status: 'rejected' }), 'ยังไม่ยืนยันตัวตน'],
    [OK(7, { banned: true }), 'บัญชีถูกระงับ'],
  ])('เจ้าของยังไม่ผ่าน (%#) → กด "ซ่อน" ไม่เรียก rpc และบอกเหตุผล', async (o, label) => {
    await mount([row({ active: false, consent_at: '2026-12-01T03:00:00Z' })], [o]);
    expect(host!.textContent).toContain(label);
    await click(btn('ซ่อน'));
    expect(rpcs).toHaveLength(0);
    expect(errBox()).toContain('ยืนยันตัวตนผ่านก่อน');
  });

  it('ไม่มีข้อมูลเจ้าของของแถวนั้นเลย → เปิดแสดงไม่ได้', async () => {
    await mount([row({ active: false, consent_at: '2026-12-01T03:00:00Z' })], []);
    await click(btn('ซ่อน'));
    expect(rpcs).toHaveLength(0);
  });

  it('ยืนยันแล้ว → แสดงชื่อที่ยืนยัน', async () => {
    await mount([row()]);
    expect(host!.textContent).toContain('ยืนยันตัวตนแล้ว · นุ่น ใจดี');
  });

  it('แถวที่แสดงอยู่แต่เจ้าของไม่ผ่านแล้ว → ยังกดซ่อนได้', async () => {
    await mount([row({ active: true, consent_at: '2026-12-01T03:00:00Z' })], [OK(7, { banned: true })]);
    await click(btn('แสดงอยู่'));
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0].args).toMatchObject({ p_active: false });
  });
});

describe('ServiceAdmin: เปิด/ปิดรับสมัคร', () => {
  it('ปิดอยู่ → กด "เปิดรับสมัคร" เรียก admin_set_partner_signup(true) แล้วรีเฟรช', async () => {
    await mount([], [], false);
    expect(host!.textContent).toContain('รับสมัครพาร์ทเนอร์: ปิดอยู่');
    await click(btn('เปิดรับสมัคร'));
    expect(rpcs).toEqual([{ fn: 'admin_set_partner_signup', args: { p_open: true } }]);
    expect(refreshAll).toHaveBeenCalledTimes(1);
    expect(routerRefresh).toHaveBeenCalledTimes(1);
  });

  it('เปิดอยู่ → กด "ปิดรับสมัคร" ส่ง false · error แล้วไม่รีเฟรช', async () => {
    rpcError = { message: 'เฉพาะแอดมิน' };
    await mount([], [], true);
    await click(btn('ปิดรับสมัคร'));
    expect(rpcs[0].args).toEqual({ p_open: false });
    expect(errBox()).toContain('เฉพาะแอดมิน');
    expect(refreshAll).not.toHaveBeenCalled();
  });
});

describe('ServiceAdmin: แก้พาร์ทเนอร์', () => {
  it('แถวที่ยินยอมแล้ว → ไม่มีช่องติ๊ก แสดงเวลายินยอม และบันทึกด้วย p_consent true', async () => {
    await mount([row({ active: false, consent_at: '2026-12-01T03:00:00Z' })]);
    await click(btn('แก้'));
    expect(chk('ยินยอม')).toBeNull();
    expect(host!.textContent).toContain('ยินยอมให้แสดงชื่อ เบอร์ และ LINE บนเว็บแล้วเมื่อ');
    await click(chk('เปิดแสดง')!);
    await click(btn('บันทึก'));
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0].args).toMatchObject({ p_id: 7, p_active: true, p_consent: true, p_zones: ['ท่าขอนยาง', 'หน้าป้าย'] });
  });

  it('แถวที่ยังไม่ยินยอม → มีช่องติ๊ก ติ๊กแล้วเปิดแสดงได้', async () => {
    await mount([row({ active: false, consent_at: null })]);
    await click(btn('แก้'));
    expect(chk('ยินยอม')!.checked).toBe(false);
    await click(chk('เปิดแสดง')!);
    await click(btn('บันทึก'));
    expect(rpcs).toHaveLength(0); // ยังไม่ติ๊กยินยอม
    await click(chk('ยินยอม')!);
    await click(btn('บันทึก'));
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0].args).toMatchObject({ p_id: 7, p_active: true, p_consent: true });
  });
});
