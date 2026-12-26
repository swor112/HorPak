import Link from 'next/link';
import PartnerCard from './PartnerCard';
import Icon from '@/components/site/Icon';
import { getT } from '@/lib/i18n-server';
import { AREAS } from '@/lib/config';
import { place } from '@/lib/i18n';
import { getServiceCategoriesSafe, getServicePartners, getSettings } from '@/lib/public-cache';
import { catIcon, catName, catOf, catPhotoUrl, catPriceText, catSub, isServiceKey, type ServicePartner } from '@/lib/services';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t('บริการเสริม · HorSure มหาสารคาม', 'Extra services · HorSure Maha Sarakham') };
}

/** บริการเสริม: หมวดที่แอดมินตั้ง (รูป ราคาเริ่มต้น) · ทีมงานคัดพาร์ทเนอร์ ลูกค้าติดต่อพาร์ทเนอร์โดยตรง เว็บไม่เก็บค่านายหน้า */
export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ type?: string; zone?: string }> }) {
  const [{ type, zone: zq }, { lang, t }] = await Promise.all([searchParams, getT()]);
  let error = false;
  const [all, s, cats] = await Promise.all([getServicePartners().catch(() => { error = true; return [] as ServicePartner[]; }), getSettings().catch(() => null), getServiceCategoriesSafe()]);

  // ตัวเลือกจากลิงก์ (?type=หมวด&zone=โซน) · ค่าที่ไม่รู้จักถือว่าไม่ได้เลือก
  const sel = isServiceKey(type, cats) ? type : null;
  const joinOpen = !!s?.partner_signup_open;
  const zones: string[] = Object.values(AREAS).flatMap((a) => [...a.z]);
  const zone = zq && zones.includes(zq) ? zq : null;
  // พาร์ทเนอร์ในหมวดที่ปิดอยู่ ไม่แสดง
  const shown = all.filter((p) => catOf(cats, p.service) && (!sel || p.service === sel) && (!zone || (p.zones ?? []).includes(zone)));

  // ลิงก์ที่คงตัวเลือกอีกอันไว้
  const href = (s: string | null, z: string | null) => { const q = new URLSearchParams(); if (s) q.set('type', s); if (z) q.set('zone', z); const v = `${q}`; return v ? `/services?${v}` : '/services'; };
  const name = (k: string) => catName(catOf(cats, k), lang, k);

  return (
    <div className="wrap svc-page">
      <h1>{t('บริการเสริม', 'Extra services')}</h1>
      <p className="note">{t('พาร์ทเนอร์ที่ทีม HorSure คัดเลือกมาให้ ติดต่อพาร์ทเนอร์ได้โดยตรง ไม่มีค่าจองหรือค่าธรรมเนียมผ่านเว็บ', 'Partners hand-picked by the HorSure team. Contact them directly, no booking fee through the site.')}</p>

      {/* 1. ปุ่มหมวดบริการ */}
      <div className="svc-cats">
        {cats.map((c) => {
          const on = sel === c.key;
          const img = catPhotoUrl(c.photo_path);
          const price = catPriceText(c, lang);
          return (
            <Link key={c.key} href={href(on ? null : c.key, zone)} className={`svc-cat${on ? ' on' : ''}${img ? ' has-img' : ''}`} aria-current={on ? 'true' : undefined}>
              {img ? <img className="svc-img" src={img} alt="" loading="lazy" width={320} height={180} /> : <span className="si"><Icon name={catIcon(c)} size={24} /></span>}
              <b>{catName(c, lang)}</b>
              <small>{catSub(c, lang)}</small>
              {price && <span className="svc-price">{price}</span>}
            </Link>
          );
        })}
      </div>

      {/* 2. เลือกโซน */}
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

      {/* 3. โหลดไม่สำเร็จ / ยังไม่มีร้าน */}
      {error && <div className="alert red">{t('โหลดรายการไม่สำเร็จ ลองรีเฟรชอีกครั้ง', 'Could not load services. Please refresh.')}</div>}
      {!error && shown.length === 0 && (
        <div className="box svc-empty">
          <p>{sel ? t(`ยังไม่มีพาร์ทเนอร์${name(sel)}`, `No ${name(sel).toLowerCase()} partners yet`) : t('ยังไม่มีพาร์ทเนอร์', 'No partners yet')}{zone ? t(` ที่รับงานโซน${zone}`, ` serving ${place(lang, zone)}`) : ''}</p>
          {zone && <p><Link href={href(sel, null)}>{t('ดูทุกโซน', 'See all zones')}</Link></p>}
          <p className="note">{t('อยากเป็นพาร์ทเนอร์กับ HorSure?', 'Want to partner with HorSure?')} {joinOpen ? <Link href="/services/join">{t('สมัครเป็นพาร์ทเนอร์', 'Apply as a partner')}</Link> : <Link href="/support">{t('คุยกับทีมงาน', 'Talk to our team')}</Link>}</p>
        </div>
      )}

      {/* 4. การ์ดร้าน (ดู PartnerCard.tsx) */}
      <div className="svc-list">
        {shown.map((p) => (
          <PartnerCard key={p.id} p={p} cats={cats} lang={lang} t={t} />
        ))}
      </div>
      <p className="note svc-foot">{t('HorSure ไม่เก็บค่านายหน้าหรือเปอร์เซ็นต์จากบริการเหล่านี้ ราคา งาน และความเสียหาย ตกลงกับพาร์ทเนอร์โดยตรง มีปัญหากับพาร์ทเนอร์ แจ้งทีมงานได้', 'HorSure takes no commission from these services. Agree on price, scope and any damage with the partner directly. Report a problem with a partner to our team.')} <Link href="/terms">{t('อ่านเงื่อนไข', 'Read the terms')}</Link> · <Link href="/support">{t('แจ้งทีมงาน', 'Contact us')}</Link>{joinOpen && shown.length > 0 && <> · <Link href="/services/join">{t('สมัครเป็นพาร์ทเนอร์', 'Apply as a partner')}</Link></>}</p>
    </div>
  );
}
