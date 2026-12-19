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
/** ย่อรูปให้ไม่เกินขนาดที่กำหนดไม่ได้ */
export class TooBigError extends Error {
  constructor(max: number) { super(`ย่อรูปให้ไม่เกิน ${fmtSize(max)} ไม่ได้ ลองถ่ายใหม่หรือเลือกรูปอื่น`); }
}

type CleanOpts = { maxSide?: number; maxBytes?: number; quality?: number };

/**
 * ทำความสะอาดรูปก่อนอัปโหลด
 * 1. ตรวจหัวไฟล์ว่าเป็น JPEG / PNG / WebP จริง
 * 2. ถอดรหัสเป็นภาพ แล้ววาดลงใหม่เป็นไฟล์ JPEG ทุกครั้ง: ข้อมูลแฝงในไฟล์ (โค้ด, ไฟล์ซ่อน, พิกัด GPS ใน EXIF) หายไปหมด
 * 3. ย่อด้านยาวไม่เกิน maxSide และลดคุณภาพทีละขั้นจนไม่เกิน maxBytes
 */
export async function cleanImage(file: File, { maxSide = 1600, maxBytes = 1024 * 1024, quality = 0.82 }: CleanOpts = {}): Promise<File> {
  const kind = await sniffFile(file);
  if (kind !== 'jpeg' && kind !== 'png' && kind !== 'webp') throw new NotImageError();
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new NotImageError(); }
  try {
    const big = Math.max(bmp.width, bmp.height);
    if (!big) throw new NotImageError();
    let side = Math.min(maxSide, big);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new NotImageError();
    const steps = [quality, quality - 0.1, quality - 0.2].filter((q) => q > 0.4);
    for (let i = 0; i < 8; i++) {
      const s = side / big;
      canvas.width = Math.max(1, Math.round(bmp.width * s));
      canvas.height = Math.max(1, Math.round(bmp.height * s));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      for (const q of steps) {
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
        if (blob && blob.size <= maxBytes) {
          return new File([blob], (file.name.replace(/\.[^.]*$/, '').replace(/[^\w-]/g, '') || 'photo') + '.jpg', { type: 'image/jpeg' });
        }
      }
      side = Math.round(side * 0.8);
    }
    throw new TooBigError(maxBytes);
  } finally {
    bmp.close();
  }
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
      const msg = e instanceof NotImageError
        ? (lang === 'en' ? 'is not an image. Choose a JPG, PNG or WebP photo.' : 'ไม่ใช่ไฟล์รูปภาพ เลือกรูป JPG, PNG หรือ WebP')
        : (lang === 'en' ? 'could not be resized. Try another photo.' : 'ย่อรูปไม่ได้ ลองเลือกรูปอื่น');
      throw new UserError(`"${f.name}" ${msg}`);
    }
  }
  return out;
}
