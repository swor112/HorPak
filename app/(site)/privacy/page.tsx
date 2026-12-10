import { createClient } from '@/lib/supabase/server';
import { Policy } from '@/lib/md';
import { PRIVACY_DEFAULT } from '@/lib/privacy-default';

export const metadata = { title: 'นโยบายความเป็นส่วนตัว · หอชัวร์ มหาสารคาม' };
export const dynamic = 'force-dynamic';

/** นโยบายความเป็นส่วนตัว (PDPA) · แอดมินแก้ข้อความได้ที่หน้าแอดมิน > นโยบายความเป็นส่วนตัว */
export default async function PrivacyPage() {
  let body = PRIVACY_DEFAULT;
  let updated: string | null = null;
  try {
    const sb = await createClient();
    const { data } = await sb.from('site_pages').select('body,updated_at').eq('key', 'privacy').maybeSingle();
    if (data?.body) { body = data.body; updated = data.updated_at; }
  } catch { /* อ่านไม่ได้ ใช้ข้อความเริ่มต้น */ }
  return (
    <div className="wrap form privacy">
      <h1>นโยบายความเป็นส่วนตัว</h1>
      {updated && <p className="note">ปรับปรุงล่าสุด {new Date(updated).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' })}</p>}
      <p className="note">กดหัวข้อเพื่ออ่านรายละเอียด</p>
      <Policy src={body} />
    </div>
  );
}
