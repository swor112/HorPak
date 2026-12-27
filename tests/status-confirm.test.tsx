// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => '/' }));

import { confirmState } from '@/lib/confirm';
import ConfirmStatusBox from '@/components/site/ConfirmStatusBox';
import ConfirmNotice from '@/components/site/ConfirmNotice';

const DAY = 86_400_000;
const now = Date.parse('2026-12-20T12:00:00Z');
const ago = (d: number) => new Date(now - d * DAY).toISOString();

describe('confirmState: ยืนยันสถานะห้องทุก N วัน', () => {
  it('เพิ่งกดยืนยัน → เหลือ 7 วัน ยังแสดง', () => {
    const s = confirmState(ago(0), 7, now);
    expect(s).toMatchObject({ daysLeft: 7, expired: false, soon: false });
  });
  it('เหลือไม่เกิน 2 วัน → ใกล้ครบกำหนด', () => {
    expect(confirmState(ago(5.5), 7, now)).toMatchObject({ daysLeft: 2, expired: false, soon: true });
  });
  it('ครบ 7 วัน → ปิดเป็นส่วนตัว', () => {
    expect(confirmState(ago(7), 7, now)).toMatchObject({ daysLeft: 0, expired: true });
    expect(confirmState(ago(30), 7, now).expired).toBe(true);
  });
  it('แอดมินตั้งวันเองได้: 3 วัน → วันที่ 4 ถูกปิด · 14 วัน → ยังแสดง', () => {
    expect(confirmState(ago(4), 3, now).expired).toBe(true);
    expect(confirmState(ago(4), 14, now).expired).toBe(false);
  });
});

describe('กล่องปุ่มแดง "ยืนยันสถานะห้อง" (หน้าประกาศของฉัน)', () => {
  it('มีปุ่มแดงปุ่มเดียว ยืนยันทุกประกาศ และบอกจำนวนวัน', () => {
    const html = renderToStaticMarkup(<ConfirmStatusBox posts={[{ id: 1, dorm_name: 'หอ A', status_confirmed_at: new Date(Date.now() - 6 * DAY).toISOString() }]} days={7} lang="th" />);
    expect(html).toContain('btn red big');
    expect(html).toContain('ยืนยันสถานะห้อง');
    expect(html).toContain('ทุก 7 วัน');
    expect(html).toContain('ปิดเป็นส่วนตัว');
    expect((html.match(/<button/g) ?? []).length).toBe(1);
  });
  const box = (posts: { ago: number; createdAgo?: number }[], days = 7) => renderToStaticMarkup(<ConfirmStatusBox days={days} lang="th"
    posts={posts.map((p, i) => ({ id: i, dorm_name: `หอ ${i}`, status_confirmed_at: new Date(Date.now() - p.ago * DAY).toISOString(), created_at: new Date(Date.now() - (p.createdAgo ?? 30) * DAY).toISOString() }))} />);
  const green = (html: string) => html.includes('confirm-box done') && !html.includes('btn red') && !html.includes('ปุ่มแดง');
  it('กดยืนยันครบทุกประกาศแล้ว → กรอบเขียว ยังกดซ้ำได้', () => {
    const html = box([{ ago: 0 }, { ago: 1 }]);
    expect(green(html)).toBe(true);
    expect(html).toContain('ยืนยันสถานะห้องแล้ว');
    expect((html.match(/<button/g) ?? []).length).toBe(1);
  });
  it('เหลือไม่เกิน 2 วัน / มีประกาศหมดอายุ → กลับเป็นแดง', () => {
    expect(green(box([{ ago: 5.5 }]))).toBe(false);
    expect(green(box([{ ago: 0 }, { ago: 8 }]))).toBe(false);
  });
  it('เพิ่งลงประกาศ ยังไม่เคยกด → แดง', () => {
    const at = new Date().toISOString();
    expect(renderToStaticMarkup(<ConfirmStatusBox posts={[{ id: 1, dorm_name: 'ใหม่', status_confirmed_at: at, created_at: at }]} days={7} lang="th" />)).toContain('btn red big');
  });
  it('แอดมินตั้งรอบ 1 วัน กดแล้วยังเป็นเขียวได้', () => expect(green(box([{ ago: 0 }], 1))).toBe(true));
  it('ประกาศที่หมดอายุ บอกชื่อว่าถูกปิดแล้ว', () => {
    const html = renderToStaticMarkup(<ConfirmStatusBox posts={[{ id: 1, dorm_name: 'หอ B', status_confirmed_at: new Date(Date.now() - 8 * DAY).toISOString() }]} days={7} lang="th" />);
    expect(html).toContain('1 ประกาศถูกปิดเป็นส่วนตัวแล้ว');
    expect(html).toContain('หอ B');
  });
  it('ไม่มีประกาศที่เปิดอยู่ → ไม่แสดงกล่อง', () => {
    expect(renderToStaticMarkup(<ConfirmStatusBox posts={[]} days={7} lang="th" />)).toBe('');
  });
});

describe('ฟอร์มลงประกาศแจ้งว่าต้องกดยืนยันทุกกี่วัน', () => {
  it('แสดงจำนวนวันจากการตั้งค่า และเตือนว่าไม่กด = ปิดเป็นส่วนตัว', () => {
    const html = renderToStaticMarkup(<ConfirmNotice days={10} lang="th" />);
    expect(html).toContain('ทุก 10 วัน');
    expect(html).toContain('ประกาศจะถูกปิดเป็นส่วนตัวอัตโนมัติ');
  });
  it('ไม่มีค่าจากฐานข้อมูล → ใช้ 7 วัน', () => {
    expect(renderToStaticMarkup(<ConfirmNotice lang="en" />)).toContain('every 7 days');
  });
  it('ทั้งฟอร์มลงประกาศใหม่และฟอร์มแก้ไขใส่ ConfirmNotice', () => {
    for (const f of ['app/(site)/post/new/page.tsx', 'app/(site)/post/[id]/edit/page.tsx'])
      expect(readFileSync(f, 'utf8')).toContain('<ConfirmNotice');
  });
});

describe('ฐานข้อมูล: migration ยืนยันสถานะห้อง', () => {
  const sql = readFileSync('supabase/migrations/20261220000013_status_confirm.sql', 'utf8');
  it('ค่าเริ่มต้น 7 วัน แอดมินแก้ได้ 1–60', () => {
    expect(sql).toMatch(/status_confirm_days int not null default 7/);
    expect(sql).toMatch(/status_confirm_days between 1 and 60/);
    expect(sql).toMatch(/status_confirm_days = coalesce\(\(p ->> 'status_confirm_days'\)::int/);
  });
  it('คนทั่วไปเห็นเฉพาะประกาศที่ยืนยันภายใน N วัน (posts / rooms / photos) และจองไม่ได้', () => {
    expect(sql.match(/status_confirmed_at > \(select public\.confirm_cutoff\(\)\)/g)?.length).toBe(3);
    expect(sql).toMatch(/create trigger guard_request_confirmed before insert on public\.requests/);
  });
  it('ปุ่มยืนยันทำงานกับประกาศของตัวเองเท่านั้น · แก้คอลัมน์ตรงตารางไม่ได้', () => {
    expect(sql).toMatch(/where owner_id = uid and status = 'active'/);
    expect(sql).toMatch(/new\.status_confirmed_at := old\.status_confirmed_at/);
  });
});
