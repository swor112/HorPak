import Link from 'next/link';
import Icon from '@/components/site/Icon';
import { getT } from '@/lib/i18n-server';
import { getServicePartners } from '@/lib/public-cache';
import { SERVICES, SERVICE_KEYS, isServiceKey, lineUrl, telUrl, type ServicePartner } from '@/lib/services';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t('บริการเสริม · หอชัวร์ มหาสารคาม', 'Extra services · HorSure Maha Sarakham') };
}

/** บริการเสริม: รับย้ายของ / ทำความสะอาดห้อง / ซักผ้า · ลูกค้าติดต่อพาร์ทเนอร์โดยตรง เว็บไม่เก็บค่าบริการ */
export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const [{ type }, { lang, t }] = await Promise.all([searchParams, getT()]);
  const sel = isServiceKey(type) ? type : null;
  let error = false;
  const all = await getServicePartners().catch(() => { error = true; return [] as ServicePartner[]; });
  const shown = sel ? all.filter((p) => p.service === sel) : all;
  const name = (k: keyof typeof SERVICES) => (lang === 'en' ? SERVICES[k].en : SERVICES[k].th);

  return (
    <div className="wrap svc-page">
      <h1>{t('บริการเสริม', 'Extra services')}</h1>
      <p className="note">{t('บริการจากพาร์ทเนอร์ของหอชัวร์ ติดต่อพาร์ทเนอร์ได้โดยตรง ไม่มีค่าจองหรือค่าธรรมเนียมผ่านเว็บ', 'Services from HorSure partners. Contact them directly, no booking fee through the site.')}</p>

      <div className="svc-cats">
        {SERVICE_KEYS.map((k) => {
          const on = sel === k;
          return (
            <Link key={k} href={on ? '/services' : `/services?type=${k}`} className={`svc-cat${on ? ' on' : ''}`} aria-current={on ? 'true' : undefined}>
              <span className="si"><Icon name={SERVICES[k].icon} size={24} /></span>
              <b>{name(k)}</b>
              <small>{lang === 'en' ? SERVICES[k].sub[1] : SERVICES[k].sub[0]}</small>
            </Link>
          );
        })}
      </div>

      {error && <div className="alert red">{t('โหลดรายการไม่สำเร็จ ลองรีเฟรชอีกครั้ง', 'Could not load services. Please refresh.')}</div>}
      {!error && shown.length === 0 && (
        <div className="box svc-empty">
          <p>{sel ? t(`ยังไม่มีพาร์ทเนอร์${name(sel)}`, `No ${name(sel).toLowerCase()} partners yet`) : t('ยังไม่มีพาร์ทเนอร์', 'No partners yet')}</p>
          <p className="note">{t('อยากเป็นพาร์ทเนอร์กับหอชัวร์?', 'Want to partner with HorSure?')} <Link href="/support">{t('คุยกับทีมงาน', 'Talk to our team')}</Link></p>
        </div>
      )}

      <div className="svc-list">
        {shown.map((p) => (
          <div key={p.id} className="svc-card">
            <div className="svc-top">
              <span className="si"><Icon name={SERVICES[p.service].icon} size={20} /></span>
              <div><h3>{p.name}</h3><span className="pill">{name(p.service)}</span></div>
            </div>
            {p.detail && <p className="svc-d">{p.detail}</p>}
            <div className="facts">
              {p.price_text && <span><i>{t('ราคา', 'Price')}</i> {p.price_text}</span>}
              {p.area_text && <span><i>{t('พื้นที่', 'Area')}</i> {p.area_text}</span>}
            </div>
            <div className="svc-act">
              {p.phone && <a className="btn" href={telUrl(p.phone)}><Icon name="phone" size={17} />{p.phone}</a>}
              {p.line_id && <a className="btn sec" href={lineUrl(p.line_id)} target="_blank" rel="noopener noreferrer">LINE {p.line_id}</a>}
            </div>
          </div>
        ))}
      </div>
      <p className="note svc-foot">{t('หอชัวร์ไม่ได้รับเงินหรือเปอร์เซ็นต์จากบริการเหล่านี้ ราคาและเงื่อนไขตกลงกับพาร์ทเนอร์โดยตรง', 'HorSure takes no money or commission from these services. Agree on price and terms with the partner directly.')}</p>
    </div>
  );
}
