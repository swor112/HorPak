import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { joinMissing, type JoinIn } from '@/app/(site)/services/join/JoinForm';

const th = (a: string) => a;
const ok = (o: Partial<JoinIn> = {}): JoinIn => ({
  service: 'move', name: 'ขนย้ายพี่เอก', detail: '', price: '', zones: ['ราชภัฏ'], phone: '0812345678', line: '', consent: true, ...o,
});

describe('joinMissing: ใบสมัครพาร์ทเนอร์', () => {
  it('ครบ → ไม่ขาดอะไร', () => expect(joinMissing(ok(), th)).toEqual([]));
  it('มีแค่ LINE ก็พอ', () => expect(joinMissing(ok({ phone: '', line: '@ake' }), th)).toEqual([]));
  it('ขาดทุกช่อง → บอกครบทุกข้อ', () => {
    expect(joinMissing(ok({ service: '', name: '  ', zones: [], phone: ' ', line: '', consent: false }), th)).toEqual([
      'ประเภทบริการ', 'ชื่อร้าน/ชื่อที่ใช้รับงาน', 'โซนที่ให้บริการ', 'เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง', 'ความยินยอมให้แสดงข้อมูลติดต่อ',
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
