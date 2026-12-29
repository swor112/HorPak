import { getSitePage } from '@/lib/public-cache';
import { Policy } from '@/lib/md';
import { TERMS_DEFAULT } from '@/lib/terms-default';
import { getLang, getT } from '@/lib/i18n-server';

export async function generateMetadata() {
  // noindex: หน้านี้มีชื่อ-ที่อยู่ผู้ให้บริการที่ต้องแสดงในเว็บ แต่ไม่ต้องขึ้นผลค้นหา · ห้ามใส่ใน robots.txt ไม่งั้น Google อ่าน noindex ไม่เจอ
  return { title: (await getLang()) === 'en' ? 'Terms of use · HorSure Maha Sarakham' : 'เงื่อนไขการใช้งาน · HorSure มหาสารคาม', robots: { index: false } };
}
export const dynamic = 'force-dynamic';

/** เงื่อนไขการใช้งาน · แอดมินแก้ข้อความได้ที่หน้าแอดมิน > นโยบายและเงื่อนไข */
export default async function TermsPage() {
  const { lang, t } = await getT();
  let body = TERMS_DEFAULT;
  let updated: string | null = null;
  try {
    const data = await getSitePage('terms');
    if (data?.body) { body = data.body; updated = data.updated_at; }
  } catch { /* อ่านไม่ได้ ใช้ข้อความเริ่มต้น */ }
  return (
    <div className="wrap form privacy">
      <h1>{t('เงื่อนไขการใช้งาน', 'Terms of use')}</h1>
      {updated && <p className="note">{t('ปรับปรุงล่าสุด', 'Last updated')} {new Date(updated).toLocaleDateString(lang === 'en' ? 'en-GB' : 'th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' })}</p>}
      {/* ข้อความทางกฎหมายภาษาไทยที่แอดมินแก้ได้ ยังไม่มีฉบับแปล */}
      {lang === 'en' && <div className="alert">These terms are written in Thai, and the Thai version is the official one. An English translation is not available yet. If you have questions, <a href="/support">contact us</a>.</div>}
      <p className="note">{t('กดหัวข้อเพื่ออ่านรายละเอียด', 'Tap a section to read it')}</p>
      <Policy src={body} />
    </div>
  );
}
