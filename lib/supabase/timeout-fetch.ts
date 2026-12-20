/**
 * fetch ที่มีเวลาจำกัด: ถ้า Supabase ไม่ตอบ จะยกเลิกคำขอแทนที่จะค้างจนฟังก์ชันของ Vercel หมดเวลา (300 วินาที)
 * (เคยเกิดจริง 17 ธ.ค. 2569 · ค้างพร้อมกัน 1,834 คำขอ) · หน้าเว็บจะขึ้น error แล้วผู้ใช้กดลองใหม่ได้ทันที
 */
export const SUPABASE_TIMEOUT_MS = 10_000;

export function timeoutFetch(ms: number = SUPABASE_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    const t = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, t]) : t;
    return fetch(input, { ...init, signal });
  };
}
