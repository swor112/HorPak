// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Loading, useFirstLoad } from '@/components/site/FirstLoad';
import { LangProvider } from '@/components/site/LangProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let host: HTMLDivElement;
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

/* หน้าจำลองที่ใช้ตัวช่วยเดียวกับ /account /verify /post/new /post/[id]/edit */
function Page({ load, id = 1 }: { load: (id: number, done: () => void) => Promise<unknown>; id?: number }) {
  const [ok, setOk] = useState(false);
  const first = useFirstLoad(() => load(id, () => setOk(true)), [id]);
  return ok ? <p>พร้อมใช้</p> : <Loading {...first} />;
}
const mount = async (el: ReactNode) => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<LangProvider lang="th">{el}</LangProvider>));
};

describe('useFirstLoad: โหลดหน้าไม่สำเร็จต้องกดลองใหม่ได้ ไม่ค้างที่ "กำลังโหลด..."', () => {
  it('รอบแรกเน็ตหลุด → ข้อความ + ปุ่มลองใหม่ → กดแล้วสำเร็จ', async () => {
    let n = 0;
    const load = vi.fn(async (_: number, done: () => void) => { if (++n === 1) throw new TypeError('Failed to fetch'); done(); });
    await mount(<Page load={load} />);
    expect(host.querySelector('[role=alert]')!.textContent).toContain('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ต');
    await act(async () => { host.querySelector('button')!.click(); });
    expect(load).toHaveBeenCalledTimes(2);
    expect(host.textContent).toBe('พร้อมใช้');
  });
  it('ระหว่างรอ → กำลังโหลด ไม่มี error', async () => {
    await mount(<Page load={() => new Promise(() => {})} />);
    expect(host.textContent).toContain('กำลังโหลด...');
    expect(host.querySelector('[role=alert]')).toBeNull();
  });
  it('error ระบบไม่หลุดข้อความดิบ', async () => {
    await mount(<Page load={async () => { throw new Error('relation "public.profiles" does not exist'); }} />);
    expect(host.textContent).not.toContain('relation');
    expect(host.querySelector('button')!.textContent).toBe('ลองใหม่');
  });
  it('เปลี่ยนรายการระหว่างรอ: ผลที่ล้มของรายการเก่าไม่ขึ้นบนรายการใหม่', async () => {
    let fail!: (e: Error) => void;
    const load = (id: number) => (id === 1 ? new Promise((_, no) => { fail = no; }) : new Promise(() => {}));
    await mount(<Page load={load} id={1} />);
    await act(async () => root.render(<LangProvider lang="th"><Page load={load} id={2} /></LangProvider>));
    await act(async () => { fail(new Error('เก่า')); });
    expect(host.querySelector('[role=alert]')).toBeNull();
  });
});
