import { describe, expect, it } from 'vitest';
import { deadline } from '@/lib/deadline';
import { bookingFee } from '@/lib/fees';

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
  it('กรอบ 2 ชม.: ขอ 19:00 → หมดเวลา 09:00 วันถัดไป', () => {
    expect(deadline(at(27, 19, 0), 2)).toBe(at(28, 9, 0));
  });
  it('ข้ามสิ้นเดือน', () => {
    expect(deadline(+new Date(2026, 10, 30, 19, 0))).toBe(+new Date(2026, 11, 1, 10, 0));
  });
});

describe('ค่าจองห้อง 3%', () => {
  it('หอให้เช่า 3% ของเงินประกัน ไม่ใช่ค่าห้องต่อเดือน: ประกัน 3,000 → 90, 2,000 → 60, 3,250 → 98', () => {
    expect(bookingFee({ kind: 'rent', month: 3000, deposit: 3000 })).toBe(90);
    expect(bookingFee({ kind: 'rent', month: 2300, deposit: 2000 })).toBe(60);
    expect(bookingFee({ kind: 'rent', month: 2800, deposit: 3250 })).toBe(98);
    expect(bookingFee({ kind: 'rent', month: 3000, deposit: 6000 })).toBe(180);
  });
  it('หอให้เช่าไม่เก็บประกัน (0 / ไม่ส่งมา) ใช้ค่าห้องต่อเดือนแทน กันค่าจองเหลือ 1 บาท', () => {
    expect(bookingFee({ kind: 'rent', month: 3000, deposit: 0 })).toBe(90);
    expect(bookingFee({ kind: 'rent', month: 2300 })).toBe(69);
    expect(bookingFee({ kind: 'rent', month: 2300, deposit: null })).toBe(69);
  });
  it('ขายต่อสัญญา 3% ของราคาขายต่อสัญญา ไม่ใช่ค่าห้องรายเดือน: 9,000 → 270', () => {
    expect(bookingFee({ kind: 'resale', month: 2900, ask: 9000 })).toBe(270);
  });
  it('ขายต่อสัญญาที่ไม่มีราคาขายต่อ ใช้ค่าห้องแทน', () => {
    expect(bookingFee({ kind: 'resale', month: 2900, ask: null })).toBe(87);
  });
  it('ขายต่อสัญญาไม่ใช้เงินประกันเป็นฐาน', () => {
    expect(bookingFee({ kind: 'resale', month: 2900, ask: 9000, deposit: 5000 })).toBe(270);
    expect(bookingFee({ kind: 'resale', month: 2900, ask: null, deposit: 5000 })).toBe(87);
  });
  it('บ้านเช่า 3% ของเงินประกันอย่างเดียว ไม่รวมค่าเช่าเดือนแรก: ประกัน 16,000 → 480', () => {
    expect(bookingFee({ kind: 'house', month: 8000, deposit: 16000 })).toBe(480);
  });
  it('บ้านเช่าไม่เก็บประกัน (0) ใช้ค่าเช่าต่อเดือนแทน: 5,500 → 165', () => {
    expect(bookingFee({ kind: 'house', month: 5500, deposit: 0 })).toBe(165);
  });
  it('ขั้นต่ำ 1 บาท และใช้อัตราที่แอดมินตั้งได้', () => {
    expect(bookingFee({ kind: 'rent', month: 10 })).toBe(1);
    expect(bookingFee({ kind: 'rent', month: 3000, deposit: 10 })).toBe(1);
    expect(bookingFee({ kind: 'rent', month: 2500, deposit: 3000 }, 0.05)).toBe(150);
  });
});
