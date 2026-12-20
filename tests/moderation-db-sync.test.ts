import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REFUND_REASONS, REPORT_REASONS, REPORT_STATUS, REVIEW_REPORT_REASONS, disputeFormError } from '@/lib/moderation';
import { REFUND_REASON_EN } from '@/lib/i18n';

/* ป้ายในหน้าเว็บต้องตรงกับ check ในฐานข้อมูล ไม่งั้นผู้ใช้เลือกเหตุผลแล้วบันทึกไม่ได้ (หรือแอดมินเห็น key ดิบ) */
const sql = readFileSync(fileURLToPath(new URL('../supabase/migrations/20261217000006_spam_reports.sql', import.meta.url)), 'utf8');
const inList = (re: RegExp) => {
  const m = sql.match(re);
  if (!m) throw new Error('ไม่พบ check ใน migration: ' + re);
  return [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort();
};

describe('เหตุผลรายงานตรงกับฐานข้อมูล (20261217000006)', () => {
  it('รายงานประกาศ: post_reports_reason_check มี key เดียวกับ REPORT_REASONS รวม spam', () => {
    expect(inList(/post_reports_reason_check\s+check \(reason in \(([^)]*)\)\)/)).toEqual(Object.keys(REPORT_REASONS).sort());
  });
  it('รายงานประกาศ: report_post รับ key ชุดเดียวกับ check', () => {
    expect(inList(/p_reason not in \(('fake'[^)]*)\)/)).toEqual(Object.keys(REPORT_REASONS).sort());
  });
  it('รายงานรีวิว: check ของ review_reports.reason และ report_review ตรงกับ REVIEW_REPORT_REASONS', () => {
    expect(inList(/reason text not null check \(reason in \(([^)]*)\)\)/)).toEqual(Object.keys(REVIEW_REPORT_REASONS).sort());
    expect(inList(/p_reason not in \(('spam'[^)]*)\)/)).toEqual(Object.keys(REVIEW_REPORT_REASONS).sort());
  });
  it('สถานะรายงานรีวิวตรงกับ REPORT_STATUS', () => {
    expect(inList(/status text not null default 'open' check \(status in \(([^)]*)\)\)/)).toEqual(Object.keys(REPORT_STATUS).sort());
  });
});

describe('เหตุผลขอเงินคืนตรงกับฐานข้อมูล (20261220000004)', () => {
  const sql2 = readFileSync(fileURLToPath(new URL('../supabase/migrations/20261220000004_refund_reason.sql', import.meta.url)), 'utf8');
  const keys = (re: RegExp) => {
    const m = sql2.match(re);
    if (!m) throw new Error('ไม่พบรายการใน migration: ' + re);
    return [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort();
  };
  it('มี 10 เหตุผล + อื่นๆ', () => {
    expect(Object.keys(REFUND_REASONS)).toHaveLength(11);
    expect(Object.keys(REFUND_REASONS).at(-1)).toBe('other');
  });
  it('disputes_refund_reason_check และ open_dispute รับ key ชุดเดียวกับ REFUND_REASONS', () => {
    expect(keys(/disputes_refund_reason_check check \(refund_reason is null or refund_reason in \(([^)]*)\)\)/)).toEqual(Object.keys(REFUND_REASONS).sort());
    expect(keys(/reason not in \(([^)]*)\) then/)).toEqual(Object.keys(REFUND_REASONS).sort());
  });
  it('ทุกเหตุผลมีป้ายภาษาอังกฤษ', () => {
    expect(Object.keys(REFUND_REASON_EN).sort()).toEqual(Object.keys(REFUND_REASONS).sort());
  });
});

describe('disputeFormError: ฟอร์มขอเงินคืน', () => {
  it('ขอเงินคืนต้องเลือกเหตุผล', () => {
    expect(disputeFormError('refund', '', 'มีรายละเอียด')).toBe('reason');
  });
  it('เลือกเหตุผลจากรายการ: รายละเอียดไม่บังคับ', () => {
    expect(disputeFormError('refund', 'room_taken', '')).toBeNull();
    expect(disputeFormError('refund', 'pay_mistake', 'โอนซ้ำ 2 รอบ')).toBeNull();
  });
  it('เลือก "อื่นๆ" ต้องพิมพ์เหตุผล (ช่องว่างล้วนไม่นับ)', () => {
    expect(disputeFormError('refund', 'other', '')).toBe('other');
    expect(disputeFormError('refund', 'other', '   \n ')).toBe('other');
    expect(disputeFormError('refund', 'other', 'เจ้าของขอเลื่อนวันเข้าอยู่')).toBeNull();
  });
  it('เรื่องอื่นที่ไม่ใช่ขอเงินคืน: ยังต้องเล่ารายละเอียด ไม่ต้องมีเหตุผล', () => {
    expect(disputeFormError('scam', '', '')).toBe('detail');
    expect(disputeFormError('scam', '', 'ถูกหลอก')).toBeNull();
  });
});
