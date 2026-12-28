// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/* แนบรูปในแชตกับทีมงาน: อัปโหลดเข้าที่เก็บส่วนตัวก่อน แล้วจึงบันทึกข้อความ */
const log: string[] = [];
let upErr: { message: string } | null = null;
let inserted: Record<string, unknown>[] = [];
let uploaded: { bucket: string; path: string; type?: string }[] = [];
let signOk = true;
const sb = {
  from: () => ({ insert: async (v: Record<string, unknown>) => { log.push('insert'); inserted.push(v); return { data: null, error: null }; } }),
  storage: { from: (bucket: string) => ({
    upload: async (path: string, _f: File, o: { contentType: string }) => { log.push('upload'); uploaded.push({ bucket, path, type: o.contentType }); return { error: upErr }; },
    createSignedUrl: async (path: string) => (signOk ? { data: { signedUrl: `https://x.test/${path}` }, error: null } : { data: null, error: { message: 'no' } }),
  }) },
};
vi.mock('@/lib/supabase/client', () => ({ createClient: () => sb }));
vi.mock('@/lib/image', async (orig) => {
  const m = await orig<typeof import('@/lib/image')>();
  return { ...m, cleanSlip: async (f: File) => { if (f.name === 'bad.txt') throw new m.NotImageError(); return new File(['clean'], 'a.jpg', { type: 'image/jpeg' }); } };
});

import { IMAGE_ONLY, msgText, sendErrText, sendSupport } from '@/lib/support';
import ChatPhoto, { PhotoPicker, PhotoPreview } from '@/components/site/ChatPhoto';
import { LangProvider } from '@/components/site/LangProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const UID = '11111111-2222-4333-8444-555555555555';
const pic = (name = 'a.png') => new File(['x'], name, { type: 'image/png' });
const send = (text: string, f: File | null) => sendSupport(sb as never, UID, text, f);

beforeEach(() => {
  log.length = 0; upErr = null; inserted = []; uploaded = []; signOk = true;
  URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
});

describe('ส่งข้อความถึงทีมงาน', () => {
  it('ข้อความล้วน: ไม่อัปโหลด และไม่ส่งคอลัมน์รูป', async () => {
    await send('  สวัสดี ', null);
    expect(log).toEqual(['insert']);
    expect(inserted).toEqual([{ user_id: UID, body: 'สวัสดี' }]);
  });
  it('มีรูป: อัปโหลดเข้า slips ก่อนบันทึก · ชื่อไฟล์ตรงกับที่ฐานข้อมูลยอมรับ', async () => {
    await send('ดูรูปนี้', pic());
    expect(log).toEqual(['upload', 'insert']);
    expect(uploaded[0]).toMatchObject({ bucket: 'slips', type: 'image/jpeg' });
    expect(uploaded[0].path).toMatch(new RegExp(`^${UID}/chat-[0-9]{13}-[a-z0-9]{6,12}\\.jpg$`));
    expect(inserted).toEqual([{ user_id: UID, body: 'ดูรูปนี้', image_path: uploaded[0].path }]);
  });
  it('รูปล้วน: ใส่ข้อความแทนให้ และไม่แสดงซ้ำใต้รูป', async () => {
    await send('  ', pic());
    expect(inserted[0].body).toBe(IMAGE_ONLY);
    const m = { id: 1, from_admin: false, body: IMAGE_ONLY, created_at: '' };
    expect(msgText({ ...m, image_path: 'x' })).toBe('');
    expect(msgText({ ...m, image_path: null })).toBe(IMAGE_ONLY);
  });
  it('อัปโหลดไม่สำเร็จ / ไฟล์ไม่ใช่รูป: ไม่บันทึกข้อความ และบอกเหตุผล', async () => {
    upErr = { message: 'row-level security' };
    const e1 = await send('x', pic()).catch((e: unknown) => e);
    expect(sendErrText(e1, 'th')).toContain('แนบรูปไม่สำเร็จ');
    const e2 = await send('x', pic('bad.txt')).catch((e: unknown) => e);
    expect(sendErrText(e2, 'th')).toContain('เปิดไฟล์นี้เป็นรูปไม่ได้');
    expect(inserted).toEqual([]);
  });
});

describe('ปุ่มและรูปในแชต', () => {
  let root: Root; let host: HTMLDivElement;
  const show = async (el: React.ReactNode) => {
    host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
    await act(async () => { root.render(<LangProvider lang="th">{el}</LangProvider>); });
  };
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

  it('เลือกรูปแล้วส่งไฟล์กลับ · เอารูปออกได้', async () => {
    const onChange = vi.fn(); const onRemove = vi.fn(); const f = pic();
    await show(<><PhotoPicker photo={null} onChange={onChange} /><PhotoPreview photo={f} onRemove={onRemove} /></>);
    const input = host.querySelector('input')!;
    Object.defineProperty(input, 'files', { value: [f] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(onChange).toHaveBeenCalledWith(f);
    expect(host.querySelector('.chat-pick')!.getAttribute('aria-label')).toBe('แนบรูป');
    await act(async () => { host.querySelector<HTMLButtonElement>('.chat-prev .btn')!.click(); });
    expect(onRemove).toHaveBeenCalledOnce();
  });
  it('รูปที่ส่งแล้วเปิดผ่านลิงก์ชั่วคราว · เปิดไม่ได้แตะลองใหม่ได้', async () => {
    signOk = false;
    await show(<ChatPhoto path="u/chat-1.jpg" />);
    const again = host.querySelector('button')!;
    expect(again.textContent).toContain('แตะเพื่อลองใหม่');
    signOk = true;
    await act(async () => { again.click(); });
    expect(host.querySelector('img')!.src).toBe('https://x.test/u/chat-1.jpg');
  });
});
