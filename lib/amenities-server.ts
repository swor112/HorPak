import { AMENITIES, type Amenity } from './amenities';
import { getAmenityRows } from './public-cache';

/** อ่านสิ่งอำนวยความสะดวกจากตาราง (แอดมินแก้ได้ · แคช 60 วินาที) · ตารางว่าง/พังใช้ fallback ในโค้ด */
export async function getAmenities(): Promise<{ all: Amenity[]; active: Amenity[]; labels: Record<string, string> }> {
  const all = await getAmenityRows().catch(() => [] as Amenity[]);
  if (!all.length) {
    const fb = AMENITIES.map((a, i) => ({ ...a, active: true, sort: i }));
    return { all: fb, active: fb, labels: Object.fromEntries(fb.map((a) => [a.key, a.label])) };
  }
  return { all, active: all.filter((a) => a.active), labels: Object.fromEntries(all.map((a) => [a.key, a.label])) };
}
