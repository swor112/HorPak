import { createClient } from '@/lib/supabase/server';
import { Policy } from '@/lib/md';
import { PRIVACY_DEFAULT } from '@/lib/privacy-default';
import { getLang, getT } from '@/lib/i18n-server';

export async function generateMetadata() {
  return { title: (await getLang()) === 'en' ? 'Privacy policy · HorSure Maha Sarakham' : 'นโยบายความเป็นส่วนตัว · หอชัวร์ มหาสารคาม' };
}
export const dynamic = 'force-dynamic';

/** นโยบายความเป็นส่วนตัว (PDPA) · แอดมินแก้ข้อความได้ที่หน้าแอดมิน > นโยบายความเป็นส่วนตัว */
export default async function PrivacyPage() {
  const { lang, t } = await getT();
  let body = PRIVACY_DEFAULT;
  let updated: string | null = null;
  try {
    const sb = await createClient();
    const { data } = await sb.from('site_pages').select('body,updated_at').eq('key', 'privacy').maybeSingle();
    if (data?.body) { body = data.body; updated = data.updated_at; }
  } catch { /* อ่านไม่ได้ ใช้ข้อความเริ่มต้น */ }
  return (
    <div className="wrap form privacy">
      <h1>{t('นโยบายความเป็นส่วนตัว', 'Privacy policy')}</h1>
      {updated && <p className="note">{t('ปรับปรุงล่าสุด', 'Last updated')} {new Date(updated).toLocaleDateString(lang === 'en' ? 'en-GB' : 'th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' })}</p>}
      {/* ตัวนโยบายเป็นข้อความทางกฎหมายภาษาไทยที่แอดมินแก้ได้ ยังไม่มีฉบับแปล */}
      {lang === 'en' && <div className="alert">This policy is written in Thai, and the Thai version is the official one. An English translation is not available yet. If you have questions, <a href="/support">contact us</a>.</div>}
      <p className="note">{t('กดหัวข้อเพื่ออ่านรายละเอียด', 'Tap a section to read it')}</p>
      <Policy src={body} />
    </div>
  );
}
