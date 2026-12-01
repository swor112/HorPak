import type { SupabaseClient } from '@supabase/supabase-js';
import { AMENITIES, type Amenity } from './amenities';

/** อ่านสิ่งอำนวยความสะดวกจากตาราง (แอดมินแก้ได้) · ตารางว่าง/พังใช้ fallback ในโค้ด */
export async function getAmenities(sb: SupabaseClient): Promise<{ all: Amenity[]; active: Amenity[]; labels: Record<string, string> }> {
  const { data } = await sb.from('amenities').select('key,label,sort,active').order('sort').order('key');
  const all = (data as Amenity[] | null) ?? [];
  if (!all.length) {
    const fb = AMENITIES.map((a, i) => ({ ...a, active: true, sort: i }));
    return { all: fb, active: fb, labels: Object.fromEntries(fb.map((a) => [a.key, a.label])) };
  }
  return { all, active: all.filter((a) => a.active), labels: Object.fromEntries(all.map((a) => [a.key, a.label])) };
}
