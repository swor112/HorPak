// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import PhotoGallery from '@/components/site/PhotoGallery';
import PartnerPhotos from '@/components/site/PartnerPhotos';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = () => {};
let root: Root; let host: HTMLDivElement;
const mount = async (el: React.ReactNode) => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); await act(async () => root.render(el)); };
const key = (k: string) => act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k })); });
const cnt = () => host.querySelector('.lb-cnt')?.textContent;
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it('รูปห้อง: เปิดเต็มจอ เลื่อนวนได้ Esc ปิด และหน้าหลังกลับมาเลื่อนได้', async () => {
  await mount(<PhotoGallery urls={['a', 'b', 'c', 'd']} />);
  expect(host.querySelector('.lb')).toBeNull();
  await act(async () => { host.querySelectorAll<HTMLButtonElement>('.gal .photo')[1].click(); });
  expect(cnt()).toBe('2 / 4');
  await key('ArrowRight'); await key('ArrowRight'); await key('ArrowRight');
  expect(cnt()).toBe('1 / 4');
  expect(document.body.style.overflow).toBe('hidden');
  await key('Escape');
  expect(host.querySelector('.lb')).toBeNull();
  expect(document.body.style.overflow).toBe('');
});
it('รูปพาร์ทเนอร์: ไม่มีรูปไม่แสดงอะไร · มีแต่ผลงานก็ได้ · ปุ่มเอารูปออกมีเฉพาะแอดมิน', async () => {
  await mount(<><PartnerPhotos name="x" shop={null} work={[]} /><PartnerPhotos name="ร้าน" shop={null} work={['u/1.jpg', 'u/2.jpg']} /></>);
  expect(host.querySelectorAll('.pp')).toHaveLength(1);
  expect(host.querySelector('.pp-shop')).toBeNull();
  expect(host.querySelectorAll('.pp-img')).toHaveLength(2);
  expect(host.textContent).not.toContain('เอารูปออก');
});
