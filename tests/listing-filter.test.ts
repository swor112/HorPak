import { describe, expect, it } from 'vitest';
import { asKind, filterListings, LISTING_KINDS } from '@/lib/listing-filter';
import type { Post } from '@/lib/db';

const post = (id: number, kind: Post['kind'], o: Partial<Post> = {}, room = {}) => ({
  id, kind, area: 'mu', zone: 'ขามเรียง', gender: 'mixed', amenities: [], ...o,
  rooms: [{ id, status: 'available', is_air: true, month_price: 3000, bedrooms: kind === 'house' ? 2 : null, ...room }],
}) as unknown as Post;
const all = [post(1, 'rent'), post(2, 'rent', { zone: 'ท่าขอนยาง', gender: 'female' }), post(3, 'house'), post(4, 'resale', {}, { month_price: 1500 }), post(5, 'rent', {}, { status: 'rented' })];
const none = { min: 0, max: 0 };
const ids = (k: Post['kind'] | null, f = {}) => filterListings(all, k, { ...none, ...f }).map((x) => x.p.id);

describe('filterListings: แท็บประเภทประกาศ', () => {
  it('แต่ละแท็บได้เฉพาะประเภทของตัวเอง ห้องเต็มไม่ขึ้น', () => {
    expect(ids('rent')).toEqual([1, 2]);
    expect(ids('house')).toEqual([3]);
    expect(ids('resale')).toEqual([4]);
  });
  it('แท็บทั้งหมด = ทุกประเภทรวมกัน ไม่ขาดไม่ซ้ำ', () => expect(ids(null).sort()).toEqual(LISTING_KINDS.flatMap((k) => ids(k)).sort()));
  it('กรองโซนและงบร่วมกับประเภท', () => {
    expect(ids('rent', { zone: 'ท่าขอนยาง' })).toEqual([2]);
    expect(ids(null, { max: 2000 })).toEqual([4]);
  });
  it('ห้องนอนใช้เฉพาะบ้านเช่า · ประเภทหอไม่ใช้กับบ้านเช่า', () => {
    expect(ids('house', { bed: 3 })).toEqual([]);
    expect(ids('rent', { bed: 3 })).toEqual([1, 2]);
    expect(ids('rent', { g: 'male' })).toEqual([1]);
    expect(ids('house', { g: 'male' })).toEqual([3]);
  });
  it('kind แปลก ๆ ใน URL = ทั้งหมด', () => { expect(asKind('xxx')).toBeNull(); expect(asKind('all')).toBeNull(); expect(asKind('house')).toBe('house'); });
});
