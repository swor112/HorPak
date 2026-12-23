import { describe, expect, it } from 'vitest';
import { endedPaid } from '@/lib/moderation';

describe('endedPaid: การจองสิ้นสุดแล้วแต่ผู้จองเคยโอนเงิน', () => {
  it('โอนแล้วแต่ห้องไม่ว่าง = ต้องบอกให้ขอคืนเงิน ไม่ใช่ "ไม่ได้ชำระ"', () => {
    expect(endedPaid('expired', { amount: 150, refunded_amount: 0 })).toBe('claim');
    expect(endedPaid('expired', { amount: 150, refunded_amount: null })).toBe('claim');
  });
  it('คืนบางส่วนยังขอที่เหลือได้ · คืนครบแล้วไม่ชวนให้ขอซ้ำ', () => {
    expect(endedPaid('expired', { amount: 150, refunded_amount: 100 })).toBe('claim');
    expect(endedPaid('expired', { amount: 150, refunded_amount: 150 })).toBe('refunded');
  });
  it('ไม่เคยจ่าย หรือการจองยังไม่สิ้นสุด = ไม่แสดง', () => {
    expect(endedPaid('expired', undefined)).toBeNull();
    expect(endedPaid('open', { amount: 150, refunded_amount: 0 })).toBeNull();
  });
});
