import PartnerPhotos from '@/components/site/PartnerPhotos';
import Icon from '@/components/site/Icon';
import type { getT } from '@/lib/i18n-server';
import { place } from '@/lib/i18n';
import { catIcon, catName, catOf, catPriceText, lineUrl, telUrl, type ServiceCategory, type ServicePartner } from '@/lib/services';

type T = Awaited<ReturnType<typeof getT>>;
type Props = { p: ServicePartner; cats: ServiceCategory[]; lang: T['lang']; t: T['t'] };

/** การ์ดร้านพาร์ทเนอร์ที่ลูกค้าเห็น · แสดงเฉพาะข้อมูลที่พาร์ทเนอร์ยินยอมให้เผยแพร่ · หน้าตาอยู่ที่ app/partner.css ข้อ 3-5 */
export default function PartnerCard({ p, cats, lang, t }: Props) {
  const cat = catOf(cats, p.service);
  const price = p.price_text || catPriceText(cat, lang); // ร้านไม่ใส่ราคา ใช้ราคาเริ่มต้นของหมวด
  const zones = (p.zones ?? []).map((z) => place(lang, z)).join(', ');

  return (
    <div className="svc-card">
      {/* ชื่อร้าน + ประเภทบริการ */}
      <div className="svc-top">
        <span className="si"><Icon name={catIcon(cat)} size={20} /></span>
        <div>
          <h3>{p.name}</h3>
          {p.owner_name && <p className="svc-owner">{t('ผู้ให้บริการ', 'Provider')}: {p.owner_name}</p>}
          <span className="pill">{catName(cat, lang, p.service)}</span>
          <span className="svc-ok"><Icon name="shield" size={14} />{t('ยืนยันตัวตนแล้ว', 'ID verified')}</span>
        </div>
      </div>
      {p.detail && <p className="svc-d">{p.detail}</p>}

      {/* รูปหน้าร้านและผลงาน */}
      <PartnerPhotos name={p.name} shop={p.shop_photo} work={p.work_photos} />

      {/* ราคาและโซน */}
      <div className="facts">
        {price && <span><i>{t('ราคา', 'Price')}</i> {price}</span>}
        <span><i>{t('โซนที่ให้บริการ', 'Serves')}</i> {zones}</span>
      </div>

      {/* ปุ่มติดต่อ */}
      <div className="svc-act">
        {p.phone && <a className="btn sec" href={telUrl(p.phone)}><Icon name="phone" size={17} />{p.phone}</a>}
        {p.line_id && <a className="btn sec" href={lineUrl(p.line_id)} target="_blank" rel="noopener noreferrer"><Icon name="chat" size={17} />LINE {p.line_id}</a>}
        {p.facebook && <a className="btn sec" href={p.facebook} target="_blank" rel="noopener noreferrer"><Icon name="facebook" size={17} />Facebook</a>}
      </div>
    </div>
  );
}
