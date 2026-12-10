import Link from 'next/link';
import Icon from './Icon';
import { getT } from '@/lib/i18n-server';

export default async function Footer() {
  const { t } = await getT();
  return (
    <footer className="foot2"><div className="wrap">
      <div className="fbrand"><span className="mark sm"><Icon name="home" size={18} /></span><span><b>{t('หอชัวร์', 'HorSure')}</b> {t('มหาสารคาม', 'Maha Sarakham')}<br /><small>{t('หาหอพักง่ายๆ ใกล้ มมส. และในเมืองมหาสารคาม', 'Easy dorm hunting near MSU and in Maha Sarakham town')}</small></span></div>
      <nav className="flinks" aria-label={t('ลิงก์ท้ายเว็บ', 'Footer links')}>
        <Link href="/?kind=rent">{t('หอให้เช่า', 'Dorms for rent')}</Link>
        <Link href="/?kind=resale">{t('ขายต่อสัญญา', 'Lease resale')}</Link>
        <Link href="/post/new">{t('ลงประกาศฟรี', 'Post for free')}</Link>
        <Link href="/privacy">{t('นโยบายความเป็นส่วนตัว', 'Privacy policy')}</Link>
        <Link href="/support">{t('แจ้งทีมงาน', 'Contact us')}</Link>
      </nav>
    </div></footer>
  );
}
