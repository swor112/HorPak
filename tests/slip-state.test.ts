import { describe, expect, it } from 'vitest';
import { canSendLate, slipStates, type MyBooking, type SlipRow } from '@/lib/bookings';

const row = (o: Partial<SlipRow>): SlipRow => ({ id: 1, request_id: 7, status: 'pending', amount: 90, refunded_amount: null, created_at: '2026-12-24T09:50:00Z', reviewed_at: null, reject_reason: null, recheck_at: null, ...o });

describe('slipStates: ใบชำระ (ใหม่ก่อน) → สถานะต่อการจอง', () => {
  it('รอตรวจ + เวลาตรวจซ้ำ', () => {
    expect(slipStates([row({ id: 2, recheck_at: '2026-12-24T10:00:00Z' })]).get(7)).toEqual({ paid: null, pending: { sentAt: '2026-12-24T09:50:00Z', recheckAt: '2026-12-24T10:00:00Z' }, rejected: null });
  });
  it('ใบล่าสุดไม่ผ่าน → มีเหตุผล', () => {
    expect(slipStates([row({ id: 3, status: 'rejected', reject_reason: 'ยอดไม่ตรง' })]).get(7)).toMatchObject({ pending: null, rejected: 'ยอดไม่ตรง' });
    expect(slipStates([row({ id: 3, status: 'rejected' })]).get(7)).toMatchObject({ rejected: '-' });
  });
  it('ใบเก่าไม่ผ่านแต่ส่งใบใหม่แล้ว → ไม่ต้องบอกเหตุผลเก่า', () => {
    expect(slipStates([row({ id: 4 }), row({ id: 3, status: 'rejected', reject_reason: 'ยอดไม่ตรง' })]).get(7)).toMatchObject({ pending: { recheckAt: null }, rejected: null });
  });
  it('ชำระแล้ว → เก็บใบที่อนุมัติไว้ใช้ขอคืนเงิน', () => {
    const s = slipStates([row({ id: 9, status: 'approved' }), row({ id: 8, status: 'rejected', reject_reason: 'x' })]).get(7)!;
    expect(s.paid?.id).toBe(9);
    expect(s.rejected).toBeNull();
  });
  it('แยกตามการจอง · ไม่นับใบที่ไม่ผูกการจอง · ไม่มีใบเลย', () => {
    const m = slipStates([row({ id: 5, request_id: 1 }), row({ id: 4, request_id: 2, status: 'approved' }), row({ id: 3, request_id: null })]);
    expect([...m.keys()]).toEqual([1, 2]);
    expect(slipStates(null).size).toBe(0);
  });
});

describe('canSendLate: โอนแล้วแต่หมดเวลา ยังแนบสลิปได้', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const b = (o: Partial<MyBooking> = {}) => ({ id: 1, room_id: 5, status: 'expired', expire_reason: 'student', student_deadline: '2026-12-24T09:00:00Z', ...o }) as MyBooking;
  it('หมดเวลาเพราะไม่ชำระ ภายใน 7 วัน → ได้', () => {
    expect(canSendLate(b(), undefined, [b()], now)).toBe(true);
    expect(canSendLate(b({ student_deadline: '2026-12-17T10:00:01Z' }), undefined, [], now)).toBe(true);
    expect(canSendLate(b({ student_deadline: '2026-12-17T09:59:59Z' }), undefined, [], now)).toBe(false);
  });
  it('ชำระแล้ว / ปิดเพราะเหตุอื่น / ยังไม่หมดเวลา → ไม่ได้', () => {
    const paid = slipStates([row({ status: 'approved' })]).get(7);
    expect(canSendLate(b(), paid, [], now)).toBe(false);
    expect(canSendLate(b({ expire_reason: 'system' }), undefined, [], now)).toBe(false);
    expect(canSendLate(b({ status: 'stpay' }), undefined, [], now)).toBe(false);
    expect(canSendLate(b({ student_deadline: null }), undefined, [], now)).toBe(false);
  });
  it('จองห้องเดิมใหม่แล้ว → ไปแนบที่การจองใหม่ · ห้องอื่นไม่เกี่ยว', () => {
    expect(canSendLate(b(), undefined, [b(), b({ id: 2, status: 'stpay' })], now)).toBe(false);
    expect(canSendLate(b(), undefined, [b(), b({ id: 2, status: 'open' })], now)).toBe(false);
    expect(canSendLate(b(), undefined, [b(), b({ id: 2, room_id: 6, status: 'open' })], now)).toBe(true);
    expect(canSendLate(b(), undefined, [b(), b({ id: 2, status: 'expired' })], now)).toBe(true);
  });
});
