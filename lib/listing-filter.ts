import type { Post, Room } from './db';

export type ListingKind = Post['kind'];
/** ลำดับประเภทประกาศบนหน้าแรก */
export const LISTING_KINDS: ListingKind[] = ['rent', 'house', 'resale'];
export const asKind = (k: string | undefined): ListingKind | null => LISTING_KINDS.find((x) => x === k) ?? null;

export type ListingFilter = {
  area?: string; zone?: string; ac?: string; min: number; max: number;
  /** ประเภทหอ (ไม่ใช้กับแท็บบ้านเช่า) */ g?: string;
  /** จำนวนห้องนอน 4 = 4 ขึ้นไป (ใช้กับแท็บบ้านเช่าเท่านั้น) */ bed?: number;
  am?: string[];
};
export type Listing = { p: Post; rooms: Room[] };

/** กรองประกาศตามแท็บ (kind = null คือ "ทั้งหมด") · ได้เฉพาะโพสต์ที่มีห้องว่างตรงเงื่อนไขอย่างน้อย 1 ห้อง */
export function filterListings(all: Post[], kind: ListingKind | null, f: ListingFilter): Listing[] {
  const g = kind === 'house' ? '' : f.g;
  const bed = kind === 'house' ? f.bed ?? 0 : 0;
  return all
    .filter((p) => (!kind || p.kind === kind)
      && (f.area !== 'city' && f.area !== 'mu' || p.area === f.area)
      && (!f.zone || p.zone === f.zone)
      && (!g || p.gender === g || p.gender === 'mixed')
      && (f.am ?? []).every((a) => (p.amenities ?? []).includes(a)))
    .map((p) => ({
      p,
      rooms: p.rooms.filter((r) => r.status === 'available'
        && (f.ac !== 'air' || r.is_air) && (f.ac !== 'fan' || !r.is_air)
        && r.month_price >= f.min && (!f.max || r.month_price <= f.max)
        && (!bed || (bed >= 4 ? (r.bedrooms ?? 0) >= 4 : r.bedrooms === bed))),
    }))
    .filter((x) => x.rooms.length > 0);
}
