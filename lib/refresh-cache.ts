'use server';

import { revalidateTag } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

/*
 * ล้างแคชข้อมูลสาธารณะ (lib/public-cache.ts) หลังมีการแก้ไข ให้ทุกคนเห็นของใหม่ทันที ไม่ต้องรอแคชหมดอายุ
 * เรียกจากหน้าจอหลังบันทึกสำเร็จ · ต้องล็อกอิน (กันคนนอกยิงล้างแคชรัว ๆ จนฐานข้อมูลรับไม่ไหว)
 */

/** เจ้าของโพสต์/ผู้ใช้: ลงประกาศ แก้ประกาศ ปิดห้อง จอง รีวิว ตอบรีวิว */
export async function refreshListings() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;
  for (const tag of ['posts', 'reviews', 'locks']) revalidateTag(tag, { expire: 0 });
}

/** พาร์ทเนอร์บริการเสริม: เจ้าของร้านหรือแอดมินแก้รูปร้าน */
export async function refreshServices() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;
  revalidateTag('services', { expire: 0 });
}

/** แอดมิน: หน้าตาเว็บ หน้าแบบข้อความ สิ่งอำนวยความสะดวก ตั้งค่าระบบ ซ่อนประกาศ */
export async function refreshAll() {
  const sb = await createClient();
  const { data: ok } = await sb.rpc('is_admin');
  if (!ok) return;
  revalidateTag('public', { expire: 0 });
}
