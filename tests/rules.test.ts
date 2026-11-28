import { describe, expect, it } from 'vitest';
import { deadline } from '@/lib/deadline';
import { resFee, stuFee } from '@/lib/fees';

/* ตัวอย่างตัวเลขทั้งหมดมาจากเอกสาร "ระบบการทำงานของเว็บ" */

const at = (d: number, h: number, m = 0) => +new Date(2026, 10, d, h, m);

describe('deadline: 3 ชม. นับเฉพาะ 08:00–20:00', () => {
  it('ขอ 18:17 → หมดเวลา 09:17 วันถัดไป (ตัวอย่างในเอกสาร)', () => {
    expect(deadline(at(27, 18, 17))).toBe(at(28, 9, 17));
  });
  it('ขอกลางวัน → บวก 3 ชม. ตรงๆ', () => {
    expect(deadline(at(27, 10, 0))).toBe(at(27, 13, 0));
  });
  it('ขอก่อน 08:00 → เริ่มนับ 08:00', () => {
    expect(deadline(at(27, 6, 30))).toBe(at(27, 11, 0));
  });
  it('ขอหลัง 20:00 → เริ่มนับ 08:00 วันถัดไป', () => {
    expect(deadline(at(27, 22, 45))).toBe(at(28, 11, 0));
  });
  it('เจ้าของหอมี 2 ชม.: ขอ 19:00 → หมดเวลา 09:00 วันถัดไป', () => {
    expect(deadline(at(27, 19, 0), 2)).toBe(at(28, 9, 0));
  });
  it('ข้ามสิ้นเดือน', () => {
    expect(deadline(+new Date(2026, 10, 30, 19, 0))).toBe(+new Date(2026, 11, 1, 10, 0));
  });
});

describe('ค่าบริการ', () => {
  it('คนปล่อยต่อสัญญา 2% ของเงินประกัน: 3,000 → 60, 5,000 → 100', () => {
    expect(resFee({ dep: 3000 })).toBe(60);
    expect(resFee({ dep: 5000 })).toBe(100);
  });
  it('นักศึกษา 1.5% ของค่าห้อง: 3,200 → 48, 1,800 → 27, 3,400 → 51', () => {
    expect(stuFee({ kind: 'rent', month: 3200 })).toBe(48);
    expect(stuFee({ kind: 'rent', month: 1800 })).toBe(27);
    expect(stuFee({ kind: 'rent', month: 3400 })).toBe(51);
  });
  it('นักศึกษา 1.5% ของราคาขายต่อ เมื่อเป็นประกาศขายต่อสัญญา', () => {
    expect(stuFee({ kind: 'resale', month: 2900, ask: 3500 })).toBe(53);
  });
});
