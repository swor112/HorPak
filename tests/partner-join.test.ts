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
    expect(sql).toMatch(/grant select \(partner_signup_open\) on (public\.)?app_settings to anon, authenticated/i));
  it('หน้าเว็บแสดงเฉพาะพาร์ทเนอร์ที่เจ้าของยืนยันแล้ว', () => expect(sql).toMatch(/active and (public\.)?partner_owner_verified\(owner_id\)/i));
  it('สมัครเองเริ่มที่ซ่อนเสมอ', () => expect(sql).toMatch(/insert into (public\.)?service_partners[\s\S]*?false/i));
  it('ตรวจว่าเปิดรับสมัครอยู่', () => expect(sql).toMatch(/partner_signup_open/));
});
