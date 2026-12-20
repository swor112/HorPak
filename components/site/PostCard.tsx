import Link from 'next/link';
import { AREAS } from '@/lib/config';
import { baht, bedRange, photoUrl, roomPrice, type Post, type Room } from '@/lib/db';
import { amenityLabel } from '@/lib/amenities';
import FavButton from './FavButton';
import { GENDER_L, KIND_L, amenEn, pick, place, type Lang } from '@/lib/i18n';

/** rating = คะแนนรวมของผู้ลงประกาศ (รีวิวติดตัวบุคคล ไม่ใช่รายโพสต์) */
type Props = { p: Post; rooms: Room[]; lockedSet: Set<number>; liked: boolean; uid: string | null; amenityLabels?: Record<string, string>; note?: React.ReactNode; lang?: Lang; rating?: { avg: number; count: number } | null };

/** การ์ดประกาศในรายการ (หน้าแรก / ที่ถูกใจ) · ปุ่มหัวใจวางทับมุมรูป อยู่นอกลิงก์ */
export default function PostCard({ p, rooms, lockedSet, liked, uid, amenityLabels = {}, note, lang = 'th', rating }: Props) {
  const t = (th: string, en: string) => (lang === 'en' ? en : th);
  const photo = [...p.post_photos].sort((a, b) => a.sort - b.sort)[0];
  const free = rooms.filter((r) => !lockedSet.has(r.id));
  const stars = rating?.count ? rating.avg.toFixed(1) : null;
  // ราคาหลักบนการ์ด = ค่าห้องต่อเดือนเสมอ (ทั้งห้องว่างและขายต่อสัญญา) · ขายต่อสัญญาแสดงราคาขายต่อเป็นบรรทัดรอง
  const shown = rooms.length ? rooms : p.rooms;
  const lo = Math.min(...shown.map((r) => r.month_price));
  const ask = p.kind === 'resale' ? Math.min(...shown.map((r) => roomPrice(p, r))) : null;
  const beds = p.kind === 'house' ? bedRange(shown) : null;
  const bedTxt = beds && (beds.lo === beds.hi ? String(beds.lo) : `${beds.lo}–${beds.hi}`);
  return (
    <div className="item-w">
      <Link href={`/p/${p.id}`} className="item">
        <div className="photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo && <img src={photoUrl(photo.path)} alt={t(`รูปห้อง ${p.dorm_name}`, `Room photo, ${p.dorm_name}`)} />}
          <span className={`lbl ${p.kind === 'resale' ? 'rs' : p.kind === 'house' ? 'hs' : ''}`}>{pick(lang, KIND_L[p.kind])}</span>
        </div>
        <div className="info">
          <h3>{p.dorm_name}</h3>
          <div style={{ fontSize: 14, fontWeight: 500 }}>
            {p.kind === 'resale' ? t('ขายต่อสัญญา', 'Lease resale') : p.kind === 'house' ? t(`ว่าง ${free.length} จาก ${rooms.length} หลัง`, `${free.length} of ${rooms.length} houses free`) : t(`ห้องว่าง ${free.length} จาก ${rooms.length} ห้อง`, `${free.length} of ${rooms.length} rooms free`)}
            {bedTxt && <>{' · '}{t(`${bedTxt} ห้องนอน`, `${bedTxt} bedroom${beds!.hi === 1 ? '' : 's'}`)}</>}
            {' · '}{[...new Set(rooms.map((r) => (r.is_air ? t('แอร์', 'Air-con') : t('พัดลม', 'Fan'))))].join('/')}
          </div>
          <div className="loc">{t('โซน', '')}{place(lang, p.zone)}, {place(lang, AREAS[p.area].n)}, {place(lang, 'มหาสารคาม')}{p.distance_text ? ` · ${p.distance_text}` : ''}</div>
          {p.amenities?.length > 0 && <div className="amen-mini">{p.amenities.slice(0, 3).map((k) => amenEn(lang, k, amenityLabel(amenityLabels, k))).join(', ')}{p.amenities.length > 3 ? t(` และอีก ${p.amenities.length - 3} อย่าง`, ` and ${p.amenities.length - 3} more`) : ''}</div>}
          <div className="facts"><span><i>{t('ค่าน้ำ', 'Water')}</i> {p.water_rate} {t('บ./หน่วย', '฿/unit')}</span><span><i>{t('ค่าไฟ', 'Electricity')}</i> {p.elec_rate} {t('บ./หน่วย', '฿/unit')}</span>{p.contract_end && <span><i>{t('สัญญาถึง', 'Lease until')}</i> {p.contract_end.slice(0, 7)}</span>}</div>
          <div className="badges">
            {note}
            {free.length === 0 && <span className="pill lockp">{t('มีผู้สนใจกำลังจอง', 'Someone is booking')}</span>}
            {p.kind !== 'resale' && p.gender !== 'mixed' && <span className="pill">{pick(lang, GENDER_L[p.gender])}</span>}
            {p.has_document && <span className="vb">{p.kind === 'resale' ? t('แนบสัญญาเช่าแล้ว', 'Lease attached') : t('ตรวจสอบที่พักแล้ว', p.kind === 'house' ? 'Property verified' : 'Dorm verified')}</span>}
            {stars && <span className="rate" title={t('คะแนนผู้ลงประกาศ', 'Poster rating')}><span className="stars">★</span> <b>{stars}</b> ({rating!.count} {t('รีวิวผู้ลงประกาศ', 'poster reviews')})</span>}
          </div>
        </div>
        <div className="pr"><div>
          <div className="price">{rooms.length > 1 ? t('เริ่ม ', 'from ') : ''}{baht(lo)} <small>{t('บาท/เดือน', '฿/month')}</small></div>
          <div className="s">{p.kind === 'house' ? t('ค่าเช่าต่อเดือน', 'Monthly rent') : t('ค่าห้องต่อเดือน', 'Monthly rent')}</div>
          {ask != null && <div className="s ask">{t('ขายต่อสัญญา', 'Lease price')} <b>{baht(ask)}</b> {t('บาท', '฿')}</div>}
        </div></div>
      </Link>
      <FavButton postId={p.id} liked={liked} uid={uid} />
    </div>
  );
}
