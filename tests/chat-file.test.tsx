// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/* แนบรูปหรือ PDF ในแชตกับทีมงาน: อัปโหลดเข้าที่เก็บส่วนตัวก่อน แล้วจึงบันทึกข้อความ */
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

import { FILE_ONLY, msgText, sendErrText, sendSupport, uploadChatFile } from '@/lib/support';
import ChatFile, { FilePicker, FilePreview } from '@/components/site/ChatFile';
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
  it('มีรูป: อัปโหลดเข้า chat-files ก่อนบันทึก · ชื่อไฟล์ตรงกับที่ฐานข้อมูลยอมรับ', async () => {
    await send('ดูรูปนี้', pic());
    expect(log).toEqual(['upload', 'insert']);
    expect(uploaded[0]).toMatchObject({ bucket: 'chat-files', type: 'image/jpeg' });
    expect(uploaded[0].path).toMatch(new RegExp(`^${UID}/chat-[0-9]{13}-[a-z0-9]{6,12}\\.jpg$`));
    expect(inserted).toEqual([{ user_id: UID, body: 'ดูรูปนี้', file_path: uploaded[0].path }]);
  });
  it('รูปล้วน: ใส่ข้อความแทนให้ และไม่แสดงซ้ำใต้รูป', async () => {
    await send('  ', pic());
    expect(inserted[0].body).toBe(FILE_ONLY);
    const m = { id: 1, from_admin: false, body: FILE_ONLY, created_at: '' };
    expect(msgText({ ...m, file_path: 'x' })).toBe('');
    expect(msgText({ ...m, file_path: null })).toBe(FILE_ONLY);
  });
  it('อัปโหลดไม่สำเร็จ / ไฟล์ไม่ใช่รูป: ไม่บันทึกข้อความ และบอกเหตุผล', async () => {
    upErr = { message: 'row-level security' };
    const e1 = await send('x', pic()).catch((e: unknown) => e);
    expect(sendErrText(e1, 'th')).toContain('แนบไฟล์ไม่สำเร็จ');
    const e2 = await send('x', pic('bad.txt')).catch((e: unknown) => e);
    expect(sendErrText(e2, 'th')).toContain('เปิดไฟล์นี้เป็นรูปไม่ได้');
    expect(inserted).toEqual([]);
  });
});

describe('ไฟล์ PDF', () => {
  const pdf = (size = 20, head = '%PDF-1.7') => new File([head, new Uint8Array(size)], 'a.pdf', { type: 'application/pdf' });
  it('PDF จริงส่งได้ทั้งฝั่งลูกค้าและทีมงาน (อยู่ในโฟลเดอร์ลูกค้า)', async () => {
    await send('', pdf());
    expect(uploaded[0]).toMatchObject({ bucket: 'chat-files', type: 'application/pdf' });
    expect(inserted[0].file_path).toMatch(/\/chat-[0-9]{13}-[a-z0-9]{6,12}\.pdf$/);
    expect(await uploadChatFile(sb as never, UID, pdf(), 'staff')).toMatch(new RegExp(`^${UID}/staff-[0-9]{13}-[a-z0-9]{6,12}\\.pdf$`));
  });
  it('เกิน 2 MB / นามสกุล PDF แต่เนื้อไม่ใช่ / ไฟล์ชนิดอื่น: ไม่อัปโหลด', async () => {
    for (const f of [pdf(2 * 1024 * 1024 + 1), pdf(20, '<html>'), new File(['x'], 'a.docx', { type: 'application/msword' })])
      expect(sendErrText(await send('x', f).catch((e: unknown) => e), 'th')).toContain('PDF');
    expect(log).toEqual([]);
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
    await show(<><FilePicker file={null} onChange={onChange} /><FilePreview file={f} onRemove={onRemove} /></>);
    const input = host.querySelector('input')!;
    Object.defineProperty(input, 'files', { value: [f] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(onChange).toHaveBeenCalledWith(f);
    expect(host.querySelector('.chat-pick')!.getAttribute('aria-label')).toBe('แนบรูปหรือไฟล์ PDF');
    await act(async () => { host.querySelector<HTMLButtonElement>('.chat-prev .btn')!.click(); });
    expect(onRemove).toHaveBeenCalledOnce();
  });
  it('รูปที่ส่งแล้วเปิดผ่านลิงก์ชั่วคราว · เปิดไม่ได้แตะลองใหม่ได้', async () => {
    signOk = false;
    await show(<ChatFile path="u/chat-1.jpg" />);
    const again = host.querySelector('button')!;
    expect(again.textContent).toContain('แตะเพื่อลองใหม่');
    signOk = true;
    await act(async () => { again.click(); });
    expect(host.querySelector('img')!.src).toBe('https://x.test/u/chat-1.jpg');
  });
  it('PDF แสดงเป็นลิงก์เปิดไฟล์', async () => {
    await show(<ChatFile path="u/staff-1.pdf" />);
    expect(host.querySelector('a.chat-pdf')!.getAttribute('href')).toBe('https://x.test/u/staff-1.pdf');
  });
});
