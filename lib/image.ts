/** ขนาดไฟล์สูงสุดของเอกสารยืนยันตัวตน (ตรงกับ file_size_limit ของ bucket id-verification) */
export const VERIFY_MAX_BYTES = 2 * 1024 * 1024;

export const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * ย่อรูปในเครื่องก่อนอัปโหลด: ด้านยาวไม่เกิน maxSide, JPEG
 * ถ้ายังเกิน maxBytes จะลดคุณภาพแล้วลดขนาดลงทีละขั้นจนพอดี
 * รูปที่เล็กพออยู่แล้วส่งไฟล์เดิม
 */
export async function shrinkImage(file: File, maxBytes = VERIFY_MAX_BYTES, maxSide = 2000): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const big = Math.max(bmp.width, bmp.height);
    if (file.size <= maxBytes && big <= maxSide) return file;
    let side = Math.min(maxSide, big);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    for (let i = 0; i < 6; i++) {
      const s = side / big;
      canvas.width = Math.round(bmp.width * s);
      canvas.height = Math.round(bmp.height * s);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      for (const q of [0.85, 0.75, 0.65]) {
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
        if (blob && blob.size <= maxBytes) {
          return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
        }
      }
      side = Math.round(side * 0.8);
    }
    throw new Error('ย่อรูปให้ไม่เกิน 2 MB ไม่ได้ ลองถ่ายใหม่หรือเลือกรูปอื่น');
  } finally {
    bmp.close();
  }
}
