import type { SupabaseClient } from '@supabase/supabase-js';
import { errText, must, UserError } from './db';
import { ConvertError, FileReadError, NotImageError, VERIFY_MAX_BYTES, cleanSlip, imageErrText, sniffFile } from './image';

/** ข้อความในแชทกับทีมงาน (ตาราง support_messages) · file_path = รูปหรือ PDF ที่แนบ (bucket ส่วนตัว chat-files) */
export type SupportMsg = { id: number; from_admin: boolean; body: string; created_at: string; file_path?: string | null; file_purged_at?: string | null };
export const SUPPORT_COLS = 'id,from_admin,body,created_at,file_path,file_purged_at';

/** แชทแสดงกี่ข้อความล่าสุด (ฐานข้อมูลส่งให้ครั้งละไม่เกิน 1,000 แถว ถ้าดึงจากเก่าสุด แชทยาวๆ จะไม่เห็นข้อความใหม่) */
export const SUPPORT_MAX = 200;

/** แชทของผู้ใช้คนหนึ่ง: ข้อความล่าสุด เรียงเก่า → ใหม่ */
export const supportThread = async (sb: SupabaseClient, userId: string) =>
  ((must(await sb.from('support_messages').select(SUPPORT_COLS).eq('user_id', userId)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(SUPPORT_MAX)) ?? []) as SupportMsg[]).reverse();

/** ข้อความแทนเมื่อส่งแต่ไฟล์ (ฐานข้อมูลบังคับให้มีข้อความเสมอ · ทีมงานส่งใช้คำเดียวกันใน admin_reply_support) */
export const FILE_ONLY = 'ส่งไฟล์แนบ';
/** ข้อความที่ต้องแสดง: ส่งแต่ไฟล์และไฟล์ยังอยู่ → ไม่ต้องแสดงคำแทน */
export const msgText = (m: SupportMsg) => (m.file_path && m.body === FILE_ONLY ? '' : m.body);

export const CHAT_BUCKET = 'chat-files';
export const isPdfPath = (p: string) => p.endsWith('.pdf');

/**
 * อัปโหลดไฟล์แนบในแชทเข้าโฟลเดอร์ของลูกค้า คืนที่อยู่ไฟล์
 * รูป: วาดใหม่เป็น JPEG เสมอ · PDF: ตรวจหัวไฟล์จริงและไม่เกิน 2 MB
 */
export async function uploadChatFile(sb: SupabaseClient, customer: string, file: File, by: 'chat' | 'staff', lang: 'th' | 'en' = 'th') {
  const en = lang === 'en';
  const pdf = (await sniffFile(file).catch(() => null)) === 'pdf';
  if (pdf && file.size > VERIFY_MAX_BYTES) throw new UserError(en ? 'The PDF must be 2 MB or smaller.' : 'ไฟล์ PDF ต้องไม่เกิน 2 MB');
  if (!pdf && file.type && !file.type.startsWith('image/')) throw new UserError(en ? 'Attach a photo (JPG, PNG, WebP) or a PDF.' : 'แนบได้เฉพาะรูป (JPG, PNG, WebP) หรือไฟล์ PDF');
  const body = pdf ? file : await cleanSlip(file);
  const path = `${customer}/${by}-${Date.now()}-${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}.${pdf ? 'pdf' : 'jpg'}`;
  const up = await sb.storage.from(CHAT_BUCKET).upload(path, body, { contentType: pdf ? 'application/pdf' : 'image/jpeg' });
  if (up.error) throw new UserError(en ? 'Upload failed. Try again, or send a text message first.' : 'แนบไฟล์ไม่สำเร็จ ลองอีกครั้ง หรือส่งเป็นข้อความก่อน');
  return path;
}

/** ลูกค้าส่งข้อความถึงทีมงาน แนบได้ 1 ไฟล์ */
export async function sendSupport(sb: SupabaseClient, uid: string, text: string, file: File | null, lang: 'th' | 'en' = 'th') {
  const file_path = file ? await uploadChatFile(sb, uid, file, 'chat', lang) : undefined;
  must(await sb.from('support_messages').insert({ user_id: uid, body: text.trim() || FILE_ONLY, ...(file_path && { file_path }) }));
}

export const sendErrText = (e: unknown, lang: 'th' | 'en') =>
  e instanceof NotImageError || e instanceof FileReadError || e instanceof ConvertError ? imageErrText(e, lang) : errText(e, lang);
