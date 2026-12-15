import { createClient } from '@supabase/supabase-js';

/** client สำหรับข้อมูลสาธารณะ (ไม่อ่าน cookie) · ใช้ในฟังก์ชันที่แคชได้ เพราะทุกคนเห็นผลเหมือนกัน
 *  สิทธิ์เท่าผู้ที่ไม่ได้ล็อกอิน (anon) ตาม RLS · ห้ามใช้อ่านข้อมูลส่วนตัว */
export function createPublicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
