import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REPORT_REASONS, REPORT_STATUS, REVIEW_REPORT_REASONS } from '@/lib/moderation';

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
