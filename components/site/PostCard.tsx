import Link from 'next/link';
import { AREAS, KINDS } from '@/lib/config';
import { baht, photoUrl, roomPrice, type Post, type Room } from '@/lib/db';
import { GENDERS, amenityLabel } from '@/lib/amenities';
import FavButton from './FavButton';

type Props = { p: Post; rooms: Room[]; lockedSet: Set<number>; liked: boolean; uid: string | null; amenityLabels?: Record<string, string>; note?: React.ReactNode };

/** การ์ดประกาศในรายการ (หน้าแรก / ที่ถูกใจ) · ปุ่มหัวใจวางทับมุมรูป อยู่นอกลิงก์ */
export default function PostCard({ p, rooms, lockedSet, liked, uid, amenityLabels = {}, note }: Props) {
  const photo = [...p.post_photos].sort((a, b) => a.sort - b.sort)[0];
  const free = rooms.filter((r) => !lockedSet.has(r.id));
  const stars = p.reviews?.length ? (p.reviews.reduce((s, r) => s + r.stars, 0) / p.reviews.length).toFixed(1) : null;
  // ราคาหลักบนการ์ด = ค่าห้องต่อเดือนเสมอ (ทั้งห้องว่างและขายต่อสัญญา) · ขายต่อสัญญาแสดงราคาขายต่อเป็นบรรทัดรอง
  const shown = rooms.length ? rooms : p.rooms;
  const lo = Math.min(...shown.map((r) => r.month_price));
  const ask = p.kind === 'resale' ? Math.min(...shown.map((r) => roomPrice(p, r))) : null;
  return (
    <div className="item-w">
      <Link href={`/p/${p.id}`} className="item">
        <div className="photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo && <img src={photoUrl(photo.path)} alt={`รูปห้อง ${p.dorm_name}`} />}
          <span className={`lbl ${p.kind === 'resale' ? 'rs' : ''}`}>{KINDS[p.kind]}</span>
        </div>
        <div className="info">
          <h3>{p.dorm_name}</h3>
          <div style={{ fontSize: 14, fontWeight: 500 }}>
            {p.kind === 'resale' ? 'ขายต่อสัญญา' : `ห้องว่าง ${free.length} จาก ${rooms.length} ห้อง`}
            {' · '}{[...new Set(rooms.map((r) => (r.is_air ? 'แอร์' : 'พัดลม')))].join('/')}
          </div>
          <div className="loc">โซน{p.zone}, {AREAS[p.area].n}, มหาสารคาม{p.distance_text ? ` · ${p.distance_text}` : ''}</div>
          {p.amenities?.length > 0 && <div className="amen-mini">{p.amenities.slice(0, 3).map((k) => amenityLabel(amenityLabels, k)).join(', ')}{p.amenities.length > 3 ? ` และอีก ${p.amenities.length - 3} อย่าง` : ''}</div>}
          <div className="facts"><span><i>ค่าน้ำ</i> {p.water_rate} บ./หน่วย</span><span><i>ค่าไฟ</i> {p.elec_rate} บ./หน่วย</span>{p.contract_end && <span><i>สัญญาถึง</i> {p.contract_end.slice(0, 7)}</span>}</div>
          <div className="badges">
            {note}
            {free.length === 0 && <span className="pill lockp">มีผู้สนใจกำลังจอง</span>}
            {p.kind === 'rent' && p.gender !== 'mixed' && <span className="pill">{GENDERS[p.gender]}</span>}
            {p.has_document && <span className="vb">{p.kind === 'resale' ? 'แนบสัญญาเช่าแล้ว' : 'ตรวจสอบที่พักแล้ว'}</span>}
            {stars && <span className="rate"><span className="stars">★</span> <b>{stars}</b> ({p.reviews!.length} รีวิว)</span>}
          </div>
        </div>
        <div className="pr"><div>
          <div className="price">{rooms.length > 1 ? 'เริ่ม ' : ''}{baht(lo)} <small>บาท/เดือน</small></div>
          <div className="s">ค่าห้องต่อเดือน</div>
          {ask != null && <div className="s ask">ขายต่อสัญญา <b>{baht(ask)}</b> บาท</div>}
        </div></div>
      </Link>
      <FavButton postId={p.id} liked={liked} uid={uid} />
    </div>
  );
}
