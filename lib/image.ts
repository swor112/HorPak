import { UserError } from './db';
/** ขนาดไฟล์ PDF สูงสุดของเอกสารยืนยันตัวตน (ตรงกับ file_size_limit ของ bucket id-verification) */
export const VERIFY_MAX_BYTES = 2 * 1024 * 1024;
/**
 * รูปทุกรูปที่อัปโหลดต้องไม่เกิน 200 KB (ตรงกับ file_size_limit ของ bucket room-photos, slips, site-assets)
 * รูปเล็กโหลดเร็วบนมือถือ และไม่เปลืองโควตาแบนด์วิดท์ของ Supabase
 */
export const IMAGE_MAX_BYTES = 200 * 1024;

export const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export type FileKind = 'jpeg' | 'png' | 'webp' | 'pdf';

/** อ่านชนิดไฟล์จากหัวไฟล์ (magic bytes) ไม่เชื่อนามสกุลหรือ content-type ที่ผู้ใช้ส่งมา */
export function sniffBytes(b: Uint8Array): FileKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'png';
  const a = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  if (b.length >= 12 && a(0, 4) === 'RIFF' && a(8, 4) === 'WEBP') return 'webp';
  if (b.length >= 5 && a(0, 5) === '%PDF-') return 'pdf';
  return null;
}

export const sniffFile = async (f: Blob) => sniffBytes(new Uint8Array(await f.slice(0, 16).arrayBuffer()));

/** ไฟล์ที่ผู้ใช้เลือกไม่ใช่รูปจริง (หรือเปิดไม่ได้) */
export class NotImageError extends Error {
  constructor() { super('ไฟล์นี้ไม่ใช่รูปภาพ เลือกรูป JPG, PNG หรือ WebP'); }
}
/** เปิดไฟล์จากเครื่องไม่ได้ เช่น รูปยังอยู่บนคลาวด์ หรือสิทธิ์อ่านไฟล์หมดอายุ */
export class FileReadError extends Error {
  constructor() { super('เปิดไฟล์นี้จากเครื่องไม่ได้ เลือกรูปอีกครั้ง'); }
}
/** ลองทุกวิธีแล้วเบราว์เซอร์ยังแปลงรูปไม่ได้ (ไม่เกี่ยวกับขนาดไฟล์ที่ผู้ใช้เลือก) */
export class ConvertError extends Error {
  constructor() { super('เบราว์เซอร์แปลงรูปนี้ไม่สำเร็จ เลือกรูปอีกครั้ง'); }
}

/** ข้อความเมื่อเตรียมรูปไม่สำเร็จ · ไม่ให้ผู้ใช้ไปย่อไฟล์เอง */
export const imageErrText = (e: unknown, lang: 'th' | 'en' = 'th') =>
  e instanceof NotImageError ? (lang === 'en' ? 'This is not a photo we can open. Choose a JPG, PNG or WebP photo.' : 'เปิดไฟล์นี้เป็นรูปไม่ได้ เลือกรูป JPG, PNG หรือ WebP')
    : e instanceof FileReadError ? (lang === 'en' ? 'Your device would not open this file. If the photo is stored in the cloud, open it once in your gallery, then choose it again.' : 'เครื่องเปิดไฟล์นี้ไม่ได้ ถ้ารูปเก็บอยู่บนคลาวด์ ให้เปิดดูในคลังรูปก่อน 1 ครั้ง แล้วเลือกใหม่')
      : (lang === 'en' ? 'Your browser could not process this photo. Close other tabs and choose it again.' : 'เบราว์เซอร์แปลงรูปนี้ไม่สำเร็จ ปิดแท็บอื่นแล้วเลือกรูปอีกครั้ง');

type CleanOpts = { maxSide?: number; maxBytes?: number; quality?: number };

/** อ่านทั้งไฟล์มาไว้ในหน่วยความจำครั้งเดียว · มือถือบางครั้งอ่านรอบแรกไม่ได้ (รูปกำลังโหลดจากคลาวด์) จึงลองซ้ำ */
async function readBytes(file: File): Promise<ArrayBuffer> {
  for (const wait of [300, 1000, 0]) {
    try { return await file.arrayBuffer(); } catch { if (wait) await new Promise((r) => setTimeout(r, wait)); }
  }
  throw new FileReadError();
}

type Src = { img: CanvasImageSource; w: number; h: number; free: () => void };
const viaBitmap = async (b: Blob): Promise<Src> => {
  const m = await createImageBitmap(b, { imageOrientation: 'from-image' });
  return { img: m, w: m.width, h: m.height, free: () => m.close() };
};
const viaImg = async (b: Blob): Promise<Src> => {
  const url = URL.createObjectURL(b);
  const el = new Image();
  try {
    await new Promise((ok, no) => { el.onload = ok; el.onerror = no; el.src = url; });
  } catch (e) { URL.revokeObjectURL(url); throw e; }
  return { img: el, w: el.naturalWidth, h: el.naturalHeight, free: () => { URL.revokeObjectURL(url); el.src = ''; } };
};

/** แปลง canvas เป็น JPEG · บางเครื่อง toBlob คืนค่าว่าง ใช้ toDataURL แทน · null = เครื่องนี้แปลงขนาดนี้ไม่ไหว */
async function toJpeg(c: HTMLCanvasElement, q: number): Promise<Blob | null> {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
  if (blob?.size) return blob;
  const [head, data] = c.toDataURL('image/jpeg', q).split(',');
  if (head !== 'data:image/jpeg;base64' || !data) return null;
  return new Blob([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], { type: 'image/jpeg' });
}

/** วาดใหม่และย่อลงเรื่อย ๆ จนไม่เกิน maxBytes · null = วาดหรือแปลงไม่ได้เลย */
async function encode({ img, w, h }: Src, maxSide: number, maxBytes: number, quality: number): Promise<Blob | null> {
  const big = Math.max(w, h);
  const canvas = document.createElement('canvas');
  // willReadFrequently: วาดด้วย CPU · การดึงภาพกลับจาก GPU ล้มเหลวได้ในมือถือ/แท็บเล็ตบางรุ่น
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const steps = [quality, quality - 0.1, quality - 0.2].filter((q) => q > 0.4);
  try {
    for (let side = Math.min(maxSide, big), i = 0; i < 12 && side >= 1; side = Math.round(side * 0.8), i++) {
      canvas.width = Math.max(1, Math.round(w * side / big));
      canvas.height = Math.max(1, Math.round(h * side / big));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const q of steps) {
        const blob = await toJpeg(canvas, q);
        if (!blob) break; // ขนาดนี้แปลงไม่ไหว ลองเล็กลง
        if (blob.size <= maxBytes) return blob;
      }
    }
    return null;
  } finally { canvas.width = canvas.height = 0; }
}

/**
 * ทำความสะอาดรูปก่อนอัปโหลด
 * 1. ตรวจหัวไฟล์ว่าเป็น JPEG / PNG / WebP จริง
 * 2. ถอดรหัสเป็นภาพ แล้ววาดลงใหม่เป็นไฟล์ JPEG ทุกครั้ง: ข้อมูลแฝงในไฟล์ (โค้ด, ไฟล์ซ่อน, พิกัด GPS ใน EXIF) หายไปหมด
 * 3. ย่อด้านยาวไม่เกิน maxSide และลดคุณภาพ/ขนาดทีละขั้นจนไม่เกิน maxBytes
 * ถอดรหัสหรือแปลงด้วยวิธีแรกไม่ได้ ลองอีกวิธีให้เอง ผู้ใช้ไม่ต้องย่อไฟล์มาก่อน
 */
export async function cleanImage(file: File, { maxSide = 1600, maxBytes = 1024 * 1024, quality = 0.82 }: CleanOpts = {}): Promise<File> {
  const bytes = await readBytes(file);
  const kind = sniffBytes(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)));
  if (kind !== 'jpeg' && kind !== 'png' && kind !== 'webp') throw new NotImageError();
  const raw = new Blob([bytes], { type: `image/${kind}` });
  let opened = false;
  for (const open of [viaBitmap, viaImg]) {
    let src: Src;
    try { src = await open(raw); } catch { continue; }
    try {
      if (!src.w || !src.h) continue;
      opened = true;
      const blob = await encode(src, maxSide, maxBytes, quality);
      if (blob) return new File([blob], (file.name.replace(/\.[^.]*$/, '').replace(/[^\w-]/g, '') || 'photo') + '.jpg', { type: 'image/jpeg' });
    } catch { /* วาดไม่ได้ ลองวิธีถัดไป */ } finally { src.free(); }
  }
  throw opened ? new ConvertError() : new NotImageError();
}

/** รูปห้อง: ด้านยาว 1600px ไม่เกิน 200 KB คมพอบนมือถือ โหลดเร็ว */
export const cleanRoomPhoto = (f: File) => cleanImage(f, { maxSide: 1600, maxBytes: IMAGE_MAX_BYTES, quality: 0.8 });
/** สลิป: ไม่เกิน 200 KB · ลดคุณภาพก่อนลดขนาด ให้ระบบยังอ่าน QR ได้ */
export const cleanSlip = (f: File) => cleanImage(f, { maxSide: 1600, maxBytes: IMAGE_MAX_BYTES, quality: 0.9 });
/** รูปหน้าแรกของเว็บ: กว้างกว่ารูปห้องเพราะเต็มจอ แต่ยังไม่เกิน 200 KB */
export const cleanHero = (f: File) => cleanImage(f, { maxSide: 1920, maxBytes: IMAGE_MAX_BYTES, quality: 0.78 });
/** เอกสารยืนยันตัวตน (รูป): ไม่เกิน 200 KB ตัวหนังสือบนบัตรยังอ่านได้ */
export const shrinkImage = (f: File) => cleanImage(f, { maxSide: 1600, maxBytes: IMAGE_MAX_BYTES, quality: 0.85 });

/** ทำความสะอาดรูปห้องทีละรูป ถ้ารูปไหนไม่ผ่านจะบอกชื่อไฟล์นั้น */
export async function cleanRoomPhotos(files: File[], lang: 'th' | 'en' = 'th'): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) {
    try { out.push(await cleanRoomPhoto(f)); } catch (e) {
      throw new UserError(`"${f.name}" · ${imageErrText(e, lang)}`);
    }
  }
  return out;
}
