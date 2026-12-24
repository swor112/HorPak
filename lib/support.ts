import type { SupabaseClient } from '@supabase/supabase-js';
import { must } from './db';

/** ข้อความในแชทกับทีมงาน (ตาราง support_messages) */
export type SupportMsg = { id: number; from_admin: boolean; body: string; created_at: string };

/** แชทแสดงกี่ข้อความล่าสุด (ฐานข้อมูลส่งให้ครั้งละไม่เกิน 1,000 แถว ถ้าดึงจากเก่าสุด แชทยาวๆ จะไม่เห็นข้อความใหม่) */
export const SUPPORT_MAX = 200;

/** แชทของผู้ใช้คนหนึ่ง: ข้อความล่าสุด เรียงเก่า → ใหม่ */
export const supportThread = async (sb: SupabaseClient, userId: string) =>
  ((must(await sb.from('support_messages').select('id,from_admin,body,created_at').eq('user_id', userId)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(SUPPORT_MAX)) ?? []) as SupportMsg[]).reverse();
