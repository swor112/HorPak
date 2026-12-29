import { headers } from 'next/headers';
import Link from 'next/link';
import { getT } from '@/lib/i18n-server';
import { CONTACT_EMAIL, CONTACT_LINE } from '@/lib/config';
import { DBD_CODE, isDbdHost } from '@/lib/dbd';
import { lineUrl } from '@/lib/services';
import Icon from './Icon';

export default async function Footer() {
  const { t } = await getT();
  const dbd = isDbdHost((await headers()).get('host'));
  return (
    <footer className="foot2"><div className="wrap">
      <div className="fbrand"><img src="/logo.png" alt="" className="mark sm" width={34} height={34} /><span><b>{t('HorSure', 'HorSure')}</b> {t('มหาสารคาม', 'Maha Sarakham')}<br /><small>{t('หาหอพักง่ายๆ ใกล้ มมส. และในเมืองมหาสารคาม', 'Easy dorm hunting near MSU and in Maha Sarakham town')}</small></span></div>
      <nav className="flinks" aria-label={t('ลิงก์ท้ายเว็บ', 'Footer links')}>
        <Link href="/?kind=rent">{t('หอให้เช่า', 'Dorms for rent')}</Link>
        <Link href="/?kind=house">{t('บ้านเช่า', 'Houses for rent')}</Link>
        <Link href="/?kind=resale">{t('ขายต่อสัญญา', 'Lease resale')}</Link>
        <Link href="/services">{t('บริการเสริม', 'Extra services')}</Link>
        <Link href="/post/new">{t('ลงประกาศฟรี', 'Post for free')}</Link>
        <Link href="/terms">{t('เงื่อนไขการใช้งาน', 'Terms of use')}</Link>
        <Link href="/privacy">{t('นโยบายความเป็นส่วนตัว', 'Privacy policy')}</Link>
        <Link href="/support">{t('แจ้งทีมงาน', 'Contact us')}</Link>
      </nav>
      <div className="fcontact">
        <a href={`mailto:${CONTACT_EMAIL}`}><Icon name="mail" size={18} />Email</a>
        <a href={lineUrl(CONTACT_LINE)} target="_blank" rel="noopener noreferrer"><Icon name="chat" size={18} />LINE</a>
      </div>
      {dbd && <div className="fdbd" role="group" aria-label={t('เครื่องหมาย DBD Registered', 'DBD Registered mark')} dangerouslySetInnerHTML={{ __html: DBD_CODE }} />}
    </div></footer>
  );
}
