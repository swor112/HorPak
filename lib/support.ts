import type { SupabaseClient } from '@supabase/supabase-js';
import { errText, must, UserError } from './db';
import { ConvertError, FileReadError, NotImageError, cleanSlip, imageErrText } from './image';

/** ข้อความในแชทกับทีมงาน (ตาราง support_messages) · image_path = รูปที่ลูกค้าแนบ (bucket ส่วนตัว slips) */
export type SupportMsg = { id: number; from_admin: boolean; body: string; created_at: string; image_path?: string | null; image_purged_at?: string | null };
export const SUPPORT_COLS = 'id,from_admin,body,created_at,image_path,image_purged_at';

/** แชทแสดงกี่ข้อความล่าสุด (ฐานข้อมูลส่งให้ครั้งละไม่เกิน 1,000 แถว ถ้าดึงจากเก่าสุด แชทยาวๆ จะไม่เห็นข้อความใหม่) */
export const SUPPORT_MAX = 200;

/** แชทของผู้ใช้คนหนึ่ง: ข้อความล่าสุด เรียงเก่า → ใหม่ */
export const supportThread = async (sb: SupabaseClient, userId: string) =>
  ((must(await sb.from('support_messages').select(SUPPORT_COLS).eq('user_id', userId)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(SUPPORT_MAX)) ?? []) as SupportMsg[]).reverse();

/** ข้อความแทนเมื่อส่งแต่รูป (ฐานข้อมูลบังคับให้มีข้อความเสมอ) */
export const IMAGE_ONLY = 'ส่งรูปภาพ';
/** ข้อความที่ต้องแสดง: ส่งแต่รูปและรูปยังอยู่ → ไม่ต้องแสดงคำแทน */
export const msgText = (m: SupportMsg) => (m.image_path && m.body === IMAGE_ONLY ? '' : m.body);

/** ลูกค้าส่งข้อความถึงทีมงาน แนบรูปได้ 1 รูป (วาดใหม่เป็น JPEG ก่อนอัปโหลดเสมอ) */
export async function sendSupport(sb: SupabaseClient, uid: string, text: string, photo: File | null, lang: 'th' | 'en' = 'th') {
  const body = text.trim();
  let image_path: string | undefined;
  if (photo) {
    const file = await cleanSlip(photo);
    image_path = `${uid}/chat-${Date.now()}-${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}.jpg`;
    const up = await sb.storage.from('slips').upload(image_path, file, { contentType: 'image/jpeg' });
    if (up.error) throw new UserError(lang === 'en' ? 'Photo upload failed. Try again, or send a text message first.' : 'แนบรูปไม่สำเร็จ ลองอีกครั้ง หรือส่งเป็นข้อความก่อน');
  }
  must(await sb.from('support_messages').insert({ user_id: uid, body: body || IMAGE_ONLY, ...(image_path && { image_path }) }));
}

export const sendErrText = (e: unknown, lang: 'th' | 'en') =>
  e instanceof NotImageError || e instanceof FileReadError || e instanceof ConvertError ? imageErrText(e, lang) : errText(e, lang);
