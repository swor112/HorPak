import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { fbUrl } from '@/lib/services';
import { joinMissing, type JoinIn } from '@/app/(site)/services/join/JoinForm';

const th = (a: string) => a;
const ok = (o: Partial<JoinIn> = {}): JoinIn => ({
  service: 'move', name: 'ขนย้ายพี่เอก', detail: '', price: '', zones: ['ราชภัฏ'], phone: '0812345678', line: '', facebook: '', consent: true, ...o,
});

describe('joinMissing: ใบสมัครพาร์ทเนอร์', () => {
  it('ครบ → ไม่ขาดอะไร', () => expect(joinMissing(ok(), th)).toEqual([]));
  it('มีแค่ LINE ก็พอ', () => expect(joinMissing(ok({ phone: '', line: '@ake' }), th)).toEqual([]));
  it('ขาดทุกช่อง → บอกครบทุกข้อ', () => {
    expect(joinMissing(ok({ service: '', name: '  ', zones: [], phone: ' ', line: '', consent: false }), th)).toEqual([
      'ประเภทบริการ', 'ชื่อร้าน/ชื่อที่ใช้รับงาน', 'โซนที่ให้บริการ', 'เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง', 'ความยินยอมให้แสดงชื่อและข้อมูลติดต่อ',
    ]);
  });
  it('ไม่ติ๊กยินยอม → ไม่ผ่าน', () => expect(joinMissing(ok({ consent: false }), th)).toHaveLength(1));
});

describe('migration partner_signup: กติกาสำคัญอยู่ครบ', () => {
  const sql = readFileSync('supabase/migrations/20261220000005_partner_signup.sql', 'utf8');
  it('ให้ anon/authenticated อ่านคอลัมน์ใหม่ได้ (ไม่งั้น select * ของ app_settings พัง)', () =>
    expect(sql).toMatch(/grant select \(partner_signup_open, partner_services_closed, partner_zones_closed\) on (public\.)?app_settings to anon, authenticated/i));
  it('หน้าเว็บแสดงเฉพาะพาร์ทเนอร์ที่เจ้าของยืนยันแล้ว', () => expect(sql).toMatch(/active and (public\.)?partner_owner_verified\(owner_id\)/i));
  it('สมัครเองเริ่มที่ซ่อนเสมอ', () => expect(sql).toMatch(/insert into (public\.)?service_partners[\s\S]*?false/i));
  it('ตรวจว่าเปิดรับสมัครอยู่ และบริการ/โซนนั้นไม่ได้ปิดรับ', () => {
    expect(sql).toMatch(/partner_signup_open/);
    expect(sql).toMatch(/p_service = any \(st\.partner_services_closed\)/);
    expect(sql).toMatch(/z && st\.partner_zones_closed/);
  });
  it('เปิดแสดงได้เฉพาะใบสมัครที่อนุมัติแล้ว · ไม่อนุมัติต้องมีเหตุผล', () => {
    expect(sql).toMatch(/new\.active and new\.review_status <> 'approved'/);
    expect(sql).toMatch(/if why is null then raise exception/);
  });
});

describe('migration reserve_72h_booking_done', () => {
  const sql = readFileSync('supabase/migrations/20261220000006_reserve_72h_booking_done.sql', 'utf8');
  it('ติดจอง 72 ชม.', () => expect(sql).toMatch(/reserve_hold_h set default 72/));
  it('ห้องเต็มแล้วเปิดรอบใหม่ → การจองเดิมเป็น done ไม่คืนเงิน (มาก่อนเงื่อนไขคืนเงิน)', () => {
    const i = sql.indexOf("if ro.status = 'rented' and p_status <> 'rented'");
    const j = sql.indexOf('perform public.cancel_paid_booking');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(j);
    expect(sql).toMatch(/status = 'done'/);
  });
});

import { refundClosed, refundDeadline } from '@/lib/moderation';

describe('ขอคืนค่าจอง: ลูกค้ากดเอง ภายในเวลาติดจอง', () => {
  const paid = '2026-12-20T00:00:00Z';
  const h = (n: number) => Date.parse(paid) + n * 3_600_000;
  it('ติดจอง/สำเร็จ: ขอได้ถึง 72 ชม. หลังชำระ', () => {
    expect(refundDeadline('open', paid, 72)).toBe(h(72));
    expect(refundClosed('open', paid, 72, h(71.9))).toBe(false);
    expect(refundClosed('open', paid, 72, h(72.1))).toBe(true);
    expect(refundClosed('done', paid, 72, h(100))).toBe(true);
  });
  it('ถูกยกเลิก / ห้องไม่ว่างตอนเงินเข้า: ไม่จำกัด 72 ชม.', () => {
    expect(refundDeadline('expired', paid, 72)).toBeNull();
    expect(refundClosed('expired', paid, 72, h(500))).toBe(false);
    expect(refundClosed('stpay', paid, 72, h(500))).toBe(false);
  });
  it('ไม่มีเวลาชำระ → ไม่ปิด', () => expect(refundClosed('open', null, 72)).toBe(false));

  const sql = readFileSync('supabase/migrations/20261220000007_refund_customer_initiated.sql', 'utf8');
  it('ระบบไม่เปิดเรื่องคืนเงินให้เองแล้ว', () => expect(sql).not.toMatch(/insert into public\.disputes \(payment_id, opened_by, kind, detail\)\s*(select|values)/));
  it('open_dispute เช็กเวลาติดจองเฉพาะการจองที่ได้ห้อง', () => {
    expect(sql).toMatch(/req_status in \('open', 'done'\)/);
    expect(sql).toMatch(/make_interval\(secs => hold \* 3600\)/);
  });
});

import { hoursAfter, roomLogReason } from '@/lib/moderation';
import { statusLockedUntil } from '@/components/site/RoomStatusControl';

describe('ล็อกสถานะห้องระหว่างติดจอง', () => {
  const at = '2026-12-20T00:00:00Z';
  const h = (n: number) => Date.parse(at) + n * 3_600_000;
  it('ติดจองจากผู้จองที่ชำระแล้ว ยังไม่ครบ 72 ชม. → ล็อก', () => expect(statusLockedUntil('reserved', true, at, 72, h(10))).toBe(h(72)));
  it('ครบ 72 ชม. แล้ว → เปลี่ยนได้', () => expect(statusLockedUntil('reserved', true, at, 72, h(72.01))).toBeNull());
  it('ไม่มีผู้จอง / ห้องว่าง / ห้องเต็ม → ไม่ล็อก', () => {
    expect(statusLockedUntil('reserved', false, at, 72, h(1))).toBeNull();
    expect(statusLockedUntil('available', true, at, 72, h(1))).toBeNull();
    expect(statusLockedUntil('rented', true, at, 72, h(1))).toBeNull();
  });
  const sql = readFileSync('supabase/migrations/20261220000008_room_status_lock_log.sql', 'utf8');
  it('ฐานข้อมูลล็อกเหมือนกัน และแอดมินข้ามได้', () => expect(sql).toMatch(/ro\.status = 'reserved' and p_status <> 'reserved' and not public\.is_admin\(\)/));
  it('บันทึกประวัติทุกการเปลี่ยนสถานะ · แอดมินเท่านั้นที่อ่านได้', () => {
    expect(sql).toMatch(/after update of status on public\.rooms/);
    expect(sql).toMatch(/for select using \(\(select public\.is_admin\(\)\)\)/);
  });
});

describe('ประวัติสถานะห้อง: เหตุผล', () => {
  it.each([
    [{ actor: 'owner', note: 'เต็ม · ลูกค้าเข้าพัก', old_status: 'reserved', new_status: 'rented' }, 'เต็ม · ลูกค้าเข้าพัก'],
    [{ actor: 'system', note: null, old_status: 'reserved', new_status: 'rented' }, 'ครบเวลาติดจอง (อัตโนมัติ)'],
    [{ actor: 'system', note: null, old_status: 'available', new_status: 'reserved' }, 'ผู้จองชำระค่าจองแล้ว'],
    [{ actor: 'admin', note: null, old_status: 'reserved', new_status: 'available' }, 'คืนค่าจองแล้ว'],
  ] as const)('%#', (l, want) => expect(roomLogReason(l)).toBe(want));
  it('hoursAfter', () => {
    expect(hoursAfter('2026-12-20T00:00:00Z', '2026-12-23T00:30:00Z')).toBe(72.5);
    expect(hoursAfter(null, '2026-12-23T00:00:00Z')).toBeNull();
  });
});

describe('migration 09: เก็บประวัติ 1 ปีตามนโยบายความเป็นส่วนตัว', () => {
  const sql = readFileSync('supabase/migrations/20261220000009_log_retention_1y.sql', 'utf8');
  it('ล้าง profile_changes, file_access_log, room_status_log ที่เก่ากว่า 1 ปี และยังล้างของเดิม', () => {
    for (const t of ['profile_changes where at', 'file_access_log where at', 'room_status_log where changed_at'])
      expect(sql).toContain(`delete from public.${t} < now() - interval '1 year'`);
    expect(sql).toContain("delete from public.security_events where at < now() - interval '180 days'");
    expect(sql).toContain('delete from public.rate_limits where expires_at < now()');
  });
});

describe('openPartnerServices', () => {
  it('ปิดรับ → ว่าง · เปิดรับ → เฉพาะบริการที่ไม่ได้ปิด · ปิดทุกโซน → ว่าง', async () => {
    const { openPartnerServices, DEFAULT_CATEGORIES } = await import('@/lib/services');
    const SERVICE_KEYS = DEFAULT_CATEGORIES.map((c) => c.key);
    const { AREAS } = await import('@/lib/config');
    expect(openPartnerServices({ partner_signup_open: false })).toEqual([]);
    expect(openPartnerServices(null)).toEqual([]);
    expect(openPartnerServices({ partner_signup_open: true })).toEqual(SERVICE_KEYS);
    expect(openPartnerServices({ partner_signup_open: true, partner_services_closed: ['move'] })).not.toContain('move');
    const all = Object.values(AREAS).flatMap((a) => [...(a.z as readonly string[])]);
    expect(openPartnerServices({ partner_signup_open: true, partner_zones_closed: all })).toEqual([]);
  });
  it('หมวดที่แอดมินเพิ่มเอง เปิดรับได้ · หมวดที่ปิดอยู่ไม่เปิดรับ', async () => {
    const { openPartnerServices, DEFAULT_CATEGORIES } = await import('@/lib/services');
    const cats = [...DEFAULT_CATEGORIES, { ...DEFAULT_CATEGORIES[0], key: 'aircon', th: 'ล้างแอร์', sort: 5 }, { ...DEFAULT_CATEGORIES[0], key: 'old', active: false }];
    const open = openPartnerServices({ partner_signup_open: true }, cats);
    expect(open[0]).toBe('aircon');
    expect(open).not.toContain('old');
  });
});

describe('migration 10: ขยายเป็น 3 ปี และนโยบายตรงกัน', () => {
  const sql = readFileSync('supabase/migrations/20261220000010_log_retention_3y.sql', 'utf8');
  it('ล้างเฉพาะที่เก่ากว่า 3 ปี และยังล้างของเดิม', () => {
    for (const t of ['profile_changes where at', 'file_access_log where at', 'room_status_log where changed_at'])
      expect(sql).toContain(`delete from public.${t} < now() - interval '3 years'`);
    expect(sql).not.toContain("'1 year'");
    expect(sql).toContain("delete from public.security_events where at < now() - interval '180 days'");
  });
  it('นโยบายความเป็นส่วนตัวระบุ 3 ปี', async () => {
    const { PRIVACY_DEFAULT } = await import('@/lib/privacy-default');
    expect(PRIVACY_DEFAULT).toContain('บันทึกการเปิดดูของแอดมิน | 3 ปี (ระบบลบอัตโนมัติ) |');
  });
});

describe('migration 11: ลบข้อมูลพาร์ทเนอร์พร้อมบัญชี', () => {
  it('owner_id ลบต่อเนื่องเมื่อลบบัญชี (ตรงกับนโยบายข้อ 13)', () => {
    const sql = readFileSync('supabase/migrations/20261220000011_partner_delete_with_account.sql', 'utf8');
    expect(sql).toMatch(/foreign key \(owner_id\) references public\.profiles \(id\) on delete cascade/);
  });
});

describe('fbUrl: ลิงก์ Facebook ที่พาร์ทเนอร์กรอก', () => {
  it.each([
    ['https://www.facebook.com/oat.moving/?mibextid=abc', 'https://www.facebook.com/oat.moving'],
    ['m.facebook.com/profile.php?id=100012345678901&ref=x', 'https://www.facebook.com/profile.php?id=100012345678901'],
    ['fb.com/oatmoving', 'https://www.facebook.com/oatmoving'],
    ['https://www.facebook.com/share/1AbC-d_/'.replace('_', ''), 'https://www.facebook.com/share/1AbC-d'],
    ['@oat.moving', 'https://www.facebook.com/oat.moving'],
  ])('%s', (a, b) => expect(fbUrl(a)).toBe(b));
  it.each(['', 'ขนย้ายพี่โอ๊ต', 'https://evil.example/facebook.com', 'https://facebook.com.evil.example/x', 'javascript:alert(1)', 'https://www.facebook.com/', 'facebook.com', 'facebook.com/profile.php'])('ไม่รับ: %s', (a) => expect(fbUrl(a)).toBeNull());
  it('กรอกลิงก์ผิด → แจ้งในใบสมัคร', () => expect(joinMissing(ok({ facebook: 'https://evil.example' }), th)).toEqual(['ลิงก์ Facebook ที่ถูกต้อง']));
});
