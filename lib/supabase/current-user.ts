import { isAuthRetryableFetchError, type SupabaseClient, type User } from '@supabase/supabase-js';

/**
 * ผู้ใช้ที่ล็อกอินอยู่ (ฝั่งเบราว์เซอร์) · null = ยังไม่ได้เข้าสู่ระบบ
 * เน็ตหลุดหรือระบบบัญชีไม่ตอบ = throw ให้หน้าขึ้นปุ่มลองใหม่ (ห้ามนับว่าออกจากระบบ แล้วพาไปหน้าเข้าสู่ระบบ)
 */
export async function currentUser(sb: SupabaseClient): Promise<User | null> {
  const { data: { user }, error } = await sb.auth.getUser();
  if (!user && isAuthRetryableFetchError(error)) throw error;
  return user;
}
