// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: async () => ({ data: null }) }) }));
import PostFields, { amenitiesLeft, emptyPostFields, postFieldsMissing } from '@/components/site/PostFields';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const AM = [{ key: 'wifi', label: 'Wi-Fi' }, { key: 'cctv', label: 'กล้อง' }];
const ok = { ...emptyPostFields(), dorm: 'หอ', water: '10', elec: '7' };
let root: Root | null = null; let host: HTMLDivElement;
afterEach(async () => { await act(async () => root?.unmount()); root = null; host?.remove(); });

it('ต้องตอบทุกข้อ: มีหรือไม่มีก็ได้ แต่ห้ามเว้น', () => {
  expect(postFieldsMissing(ok, 'th', AM).join()).toContain('สิ่งอำนวยความสะดวกอีก 2 ข้อ');
  expect(postFieldsMissing({ ...ok, amenities: ['wifi'] }, 'th', AM).join()).toContain('อีก 1 ข้อ');
  expect(postFieldsMissing({ ...ok, amenities: ['wifi'], amenitiesNo: ['cctv'] }, 'th', AM)).toEqual([]);
  // ข้อเก่าที่แอดมินปิดไปแล้วไม่นับแทนข้อที่เปิดอยู่
  expect(amenitiesLeft({ ...ok, amenities: ['old', 'wifi'] }, AM).map((a) => a.key)).toEqual(['cctv']);
});
it('เน้นข้อที่ยังไม่ตอบ · กดซ้ำไม่ทำให้กลับไปว่าง · สลับ ✓ ✗ ได้', async () => {
  const Form = () => { const [v, set] = useState(ok); return <PostFields v={v} onChange={set} rs={false} amenities={AM} showMissing />; };
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root!.render(<Form />));
  const miss = () => host.querySelectorAll('.amen-yn.miss').length;
  const tap = (s: string) => act(async () => host.querySelector<HTMLButtonElement>(s)!.click());
  expect(miss()).toBe(2);
  await tap('.amen-yn .y'); await tap('.amen-yn .y');
  expect(miss()).toBe(1);
  expect(host.textContent).toContain('ตอบแล้ว 1/2');
  await tap('.amen-yn .n');
  expect(host.querySelector('.amen-yn')!.className).toContain('no');
  await tap('.amen-yn:last-child .n');
  expect(miss()).toBe(0);
  expect(host.querySelector('[role=alert]')).toBeNull();
});
