// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConvertError, FileReadError, NotImageError, shrinkImage } from '@/lib/image';

/* jsdom ไม่มี canvas จริง: จำลองเฉพาะผลของเบราว์เซอร์ แล้วดูว่าระบบลองวิธีสำรองเองครบ */
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const pic = (read?: () => Promise<ArrayBuffer>) => {
  const f = new File([JPG], '1000001183.jpg', { type: 'image/jpeg' });
  f.arrayBuffer = read ?? (async () => JPG.buffer.slice(0) as ArrayBuffer);
  return f;
};
let toBlob: (this: HTMLCanvasElement, cb: BlobCallback) => void;
let dataUrl: string;
beforeEach(() => {
  toBlob = (cb) => cb(new Blob(['ok']));
  dataUrl = 'data:,';
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000, close: () => {} }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => {}, drawImage: () => {} } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, cb) { toBlob.call(this, cb); });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => dataUrl);
  // รูปเปิดด้วย <img> ไม่ได้ เพื่อทดสอบทีละวิธี
  URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
  vi.stubGlobal('Image', class { onerror?: () => void; set src(v: string) { if (v) queueMicrotask(() => this.onerror?.()); } });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('toBlob คืนค่าว่าง → ใช้ toDataURL แทน ไม่ให้ลูกค้าย่อเอง', async () => {
  toBlob = (cb) => cb(null);
  dataUrl = `data:image/jpeg;base64,${btoa('jpeg')}`;
  expect((await shrinkImage(pic())).size).toBe(4);
});
it('รูปยังใหญ่เกิน หรือแปลงขนาดใหญ่ไม่ไหว → ย่อลงเองจนผ่าน', async () => {
  toBlob = function (cb) { cb(this.width > 1000 ? null : new Blob([new Uint8Array(this.width > 500 ? 300 * 1024 : 100)])); };
  expect((await shrinkImage(pic())).size).toBe(100);
});
it('อ่านไฟล์รอบแรกไม่ได้ → ลองซ้ำเอง', async () => {
  let n = 0;
  const out = await shrinkImage(pic(async () => { if (!n++) throw new DOMException('x', 'NotReadableError'); return JPG.buffer.slice(0) as ArrayBuffer; }));
  expect(out.type).toBe('image/jpeg');
  expect(n).toBe(2);
});
it('บอกสาเหตุตรงกับปัญหา: อ่านไฟล์ไม่ได้ / แปลงไม่ได้ / ไม่ใช่รูป', async () => {
  await expect(shrinkImage(pic(async () => { throw new DOMException('x', 'NotReadableError'); }))).rejects.toBeInstanceOf(FileReadError);
  toBlob = (cb) => cb(null);
  await expect(shrinkImage(pic())).rejects.toBeInstanceOf(ConvertError);
  await expect(shrinkImage(pic(async () => new TextEncoder().encode('<html>').buffer as ArrayBuffer))).rejects.toBeInstanceOf(NotImageError);
});
