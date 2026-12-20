import Link from 'next/link';
import Icon from '@/components/site/Icon';
import { getT } from '@/lib/i18n-server';
import { AREAS } from '@/lib/config';
import { place } from '@/lib/i18n';
import { getServicePartners, getSettings } from '@/lib/public-cache';
import { SERVICES, SERVICE_KEYS, isServiceKey, lineUrl, telUrl, type ServicePartner } from '@/lib/services';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t('บริการเสริม · หอชัวร์ มหาสารคาม', 'Extra services · HorSure Maha Sarakham') };
}

/** บริการเสริม: รับย้ายหอ / ทำความสะอาดห้อง / ซักผ้า · ทีมงานคัดพาร์ทเนอร์ ลูกค้าติดต่อพาร์ทเนอร์โดยตรง เว็บไม่เก็บค่านายหน้า */
export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ type?: string; zone?: string }> }) {
  const [{ type, zone: zq }, { lang, t }] = await Promise.all([searchParams, getT()]);
  const sel = isServiceKey(type) ? type : null;
  let error = false;
  const [all, s] = await Promise.all([getServicePartners().catch(() => { error = true; return [] as ServicePartner[]; }), getSettings().catch(() => null)]);
  const joinOpen = !!s?.partner_signup_open;
  const zones: string[] = Object.values(AREAS).flatMap((a) => [...a.z]);
  const zone = zq && zones.includes(zq) ? zq : null;
  const shown = all.filter((p) => (!sel || p.service === sel) && (!zone || (p.zones ?? []).includes(zone)));
  const href = (s: string | null, z: string | null) => { const q = new URLSearchParams(); if (s) q.set('type', s); if (z) q.set('zone', z); const v = `${q}`; return v ? `/services?${v}` : '/services'; };
  const name = (k: keyof typeof SERVICES) => (lang === 'en' ? SERVICES[k].en : SERVICES[k].th);

  return (
    <div className="wrap svc-page">
      <h1>{t('บริการเสริม', 'Extra services')}</h1>
      <p className="note">{t('พาร์ทเนอร์ที่ทีมหอชัวร์คัดเลือกมาให้ ติดต่อพาร์ทเนอร์ได้โดยตรง ไม่มีค่าจองหรือค่าธรรมเนียมผ่านเว็บ', 'Partners hand-picked by the HorSure team. Contact them directly, no booking fee through the site.')}</p>

      <div className="svc-cats">
        {SERVICE_KEYS.map((k) => {
          const on = sel === k;
          return (
            <Link key={k} href={href(on ? null : k, zone)} className={`svc-cat${on ? ' on' : ''}`} aria-current={on ? 'true' : undefined}>
              <span className="si"><Icon name={SERVICES[k].icon} size={24} /></span>
              <b>{name(k)}</b>
              <small>{lang === 'en' ? SERVICES[k].sub[1] : SERVICES[k].sub[0]}</small>
            </Link>
          );
        })}
      </div>

      <form className="svc-zone" action="/services">
        {sel && <input type="hidden" name="type" value={sel} />}
        <label htmlFor="svZ"><Icon name="pin" size={17} />{t('โซนของคุณ', 'Your zone')}</label>
        <select id="svZ" name="zone" defaultValue={zone ?? ''}>
          <option value="">{t('ทุกโซน', 'All zones')}</option>
          {Object.entries(AREAS).map(([k, a]) => (
            <optgroup key={k} label={place(lang, a.n)}>{a.z.map((z) => <option key={z} value={z}>{place(lang, z)}</option>)}</optgroup>
          ))}
        </select>
        <button className="btn">{t('ดู', 'Show')}</button>
      </form>

      {error && <div className="alert red">{t('โหลดรายการไม่สำเร็จ ลองรีเฟรชอีกครั้ง', 'Could not load services. Please refresh.')}</div>}
      {!error && shown.length === 0 && (
        <div className="box svc-empty">
          <p>{sel ? t(`ยังไม่มีพาร์ทเนอร์${name(sel)}`, `No ${name(sel).toLowerCase()} partners yet`) : t('ยังไม่มีพาร์ทเนอร์', 'No partners yet')}{zone ? t(` ที่รับงานโซน${zone}`, ` serving ${place(lang, zone)}`) : ''}</p>
          {zone && <p><Link href={href(sel, null)}>{t('ดูทุกโซน', 'See all zones')}</Link></p>}
          <p className="note">{t('อยากเป็นพาร์ทเนอร์กับหอชัวร์?', 'Want to partner with HorSure?')} {joinOpen ? <Link href="/services/join">{t('สมัครเป็นพาร์ทเนอร์', 'Apply as a partner')}</Link> : <Link href="/support">{t('คุยกับทีมงาน', 'Talk to our team')}</Link>}</p>
        </div>
      )}

      <div className="svc-list">
        {shown.map((p) => (
          <div key={p.id} className="svc-card">
            <div className="svc-top">
              <span className="si"><Icon name={SERVICES[p.service].icon} size={20} /></span>
              <div><h3>{p.name}</h3><span className="pill">{name(p.service)}</span><span className="svc-ok"><Icon name="shield" size={14} />{t('ยืนยันตัวตนแล้ว', 'ID verified')}</span></div>
            </div>
            {p.detail && <p className="svc-d">{p.detail}</p>}
            <div className="facts">
              {p.price_text && <span><i>{t('ราคา', 'Price')}</i> {p.price_text}</span>}
              <span><i>{t('โซนที่ให้บริการ', 'Serves')}</i> {(p.zones ?? []).map((z) => place(lang, z)).join(', ')}</span>
            </div>
            <div className="svc-act">
              {p.phone && <a className="btn" href={telUrl(p.phone)}><Icon name="phone" size={17} />{p.phone}</a>}
              {p.line_id && <a className="btn sec" href={lineUrl(p.line_id)} target="_blank" rel="noopener noreferrer">LINE {p.line_id}</a>}
            </div>
          </div>
        ))}
      </div>
      <p className="note svc-foot">{t('หอชัวร์ไม่เก็บค่านายหน้าหรือเปอร์เซ็นต์จากบริการเหล่านี้ ราคา งาน และความเสียหาย ตกลงกับพาร์ทเนอร์โดยตรง มีปัญหากับพาร์ทเนอร์ แจ้งทีมงานได้', 'HorSure takes no commission from these services. Agree on price, scope and any damage with the partner directly. Report a problem with a partner to our team.')} <Link href="/terms">{t('อ่านเงื่อนไข', 'Read the terms')}</Link> · <Link href="/support">{t('แจ้งทีมงาน', 'Contact us')}</Link>{joinOpen && shown.length > 0 && <> · <Link href="/services/join">{t('สมัครเป็นพาร์ทเนอร์', 'Apply as a partner')}</Link></>}</p>
    </div>
  );
}
