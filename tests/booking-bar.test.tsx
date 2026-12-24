import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import BookingBar, { type HoldItem } from '../components/site/BookingBar';

const at = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const item = (o: Partial<HoldItem>): HoldItem => ({ id: 1, href: '/p/22?room=21', label: 'หอ A ห้อง 102', deadline: at(20), pending: false, ...o });
const html = (items: HoldItem[]) => renderToStaticMarkup(<BookingBar items={items} />);

describe('แถบกำลังจอง', () => {
  it('ไม่มีการจองค้าง = ไม่แสดงอะไร', () => {
    expect(html([])).toBe('');
  });

  it('แสดงเวลาที่เหลือและปุ่มไปชำระเงิน', () => {
    const out = html([item({ deadline: at(12) })]);
    expect(out).toContain('เหลือเวลาชำระ');
    expect(out).toMatch(/1[12]:\d\d/);
    expect(out).toContain('ไปชำระเงิน');
    expect(out).toContain('href="/p/22?room=21"');
  });

  it('ใกล้หมดเวลา = แถบสีเตือน · หมดเวลา = บอกให้แนบสลิป', () => {
    expect(html([item({ deadline: at(3) })])).toContain('hold-bar hot');
    const over = html([item({ deadline: at(-1) })]);
    expect(over).toContain('hold-bar over');
    expect(over).toContain('แนบสลิป');
  });

  it('ส่งสลิปแล้ว = รอตรวจ · ขึ้นรายการที่ยังไม่จ่ายก่อน และบอกจำนวนที่เหลือ', () => {
    expect(html([item({ pending: true })])).toContain('ส่งสลิปแล้ว รอผลตรวจ');
    const two = html([item({ id: 1, pending: true }), item({ id: 2, label: 'หอ B ห้อง 5', deadline: at(25) })]);
    expect(two).toContain('หอ B ห้อง 5');
    expect(two).toContain('อีก 1 รายการ');
  });
});
