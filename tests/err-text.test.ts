import { describe, expect, it } from 'vitest';
import { errText, UserError } from '@/lib/db';

/* ข้อ 20: แสดงเฉพาะข้อความที่เราตั้งใจเขียนให้ผู้ใช้อ่าน · error ระบบต้องไม่หลุดชื่อตาราง/คอลัมน์/stack */
const GENERIC_TH = 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง ถ้ายังไม่ได้ ติดต่อทีมงานที่หน้า "ขอความช่วยเหลือ"';

describe('errText', () => {
  it('ข้อความ raise exception ภาษาไทย (P0001) แสดงครบตามเดิม', () => {
    expect(errText({ code: 'P0001', message: 'จองได้สูงสุด 10 ครั้งต่อวัน ลองใหม่พรุ่งนี้' })).toBe('จองได้สูงสุด 10 ครั้งต่อวัน ลองใหม่พรุ่งนี้');
    expect(errText({ code: 'P0001', message: 'LINE ID ต้องมี 1–50 ตัวอักษร', hint: 'contact_info' })).toBe('LINE ID ต้องมี 1–50 ตัวอักษร');
    // ภาษาอังกฤษก็ไม่แปลข้อความ raise (ข้อความมาจากฐานข้อมูลเป็นไทย)
    expect(errText({ code: 'P0001', message: 'มีผู้สนใจกำลังจองห้องนี้อยู่' }, 'en')).toBe('มีผู้สนใจกำลังจองห้องนี้อยู่');
  });

  it('ข้อความไทยที่โค้ดเรา/edge function ส่งมา (ไม่มี code) แสดงตามเดิม', () => {
    expect(errText(new Error('ยอดเงินในสลิป (1 บาท) ไม่ตรงกับค่าจอง 90 บาท'))).toBe('ยอดเงินในสลิป (1 บาท) ไม่ตรงกับค่าจอง 90 บาท');
    expect(errText({ message: 'อีเมลยืนยันไม่ตรงกับบัญชีนี้' })).toBe('อีเมลยืนยันไม่ตรงกับบัญชีนี้');
  });

  it('UserError ภาษาอังกฤษที่เราเขียนเอง แสดงตามเดิม', () => {
    expect(errText(new UserError('"a.heic" is not an image. Choose a JPG, PNG or WebP photo.'), 'en')).toBe('"a.heic" is not an image. Choose a JPG, PNG or WebP photo.');
  });

  it('error ระบบไม่หลุดรายละเอียดภายใน', () => {
    const leaks = [
      { code: '42P01', message: 'relation "public.payments" does not exist' },
      { code: '42501', message: 'new row violates row-level security policy for table "posts"' },
      { code: '23505', message: 'duplicate key value violates unique constraint "favorites_pkey"' },
      { code: '23514', message: 'new row for relation "rooms" violates check constraint "rooms_month_price_check"' },
      { code: '22P02', message: 'invalid input syntax for type integer: "ห้อง"' }, // มีอักษรไทยของผู้ใช้ แต่เป็น error ระบบ
      { code: 'P0001', message: 'pg_net: request failed' }, // P0001 ที่ไม่ใช่ข้อความของเรา
      { code: 'PGRST202', message: 'Could not find the function public.secret_fn(p_x) in the schema cache' },
      new Error('TypeError: Cannot read properties of undefined (reading \'id\')\n    at /var/task/app.js:1:2'),
      { name: 'AuthApiError', message: 'Database error saving new user', status: 500, code: 'unexpected_failure' },
      { statusCode: '400', message: 'new row violates row-level security policy', error: 'Unauthorized' },
    ];
    for (const e of leaks) {
      const out = errText(e);
      expect(out).not.toMatch(/relation|policy|constraint|pkey|schema|syntax|undefined|var\/task|pg_net|Database|integer/);
    }
    expect(errText(leaks[0])).toBe(GENERIC_TH);
    expect(errText(leaks[1])).toContain('ไม่มีสิทธิ์');
    expect(errText(leaks[2])).toContain('มีข้อมูลนี้อยู่แล้ว');
  });

  it('error ที่รู้สาเหตุบอกวิธีแก้ · สองภาษา', () => {
    expect(errText(new Error('Failed to fetch'))).toBe('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่');
    expect(errText(new Error('Failed to fetch'), 'en')).toBe('Could not connect. Check your internet and try again.');
    expect(errText({ code: 'PGRST301', message: 'JWT expired' }, 'en')).toBe('Your session has expired. Please log in again.');
    expect(errText({ statusCode: '413', message: 'The object exceeded the maximum allowed size' })).toContain('ไฟล์ใหญ่เกิน');
    expect(errText({ status: 429, message: 'email rate limit exceeded' })).toContain('ถี่เกินไป');
  });

  it('ค่าที่ไม่ใช่ error → ข้อความกลาง', () => {
    expect(errText(null)).toBe(GENERIC_TH);
    expect(errText('boom')).toBe(GENERIC_TH);
    expect(errText(undefined, 'en')).toBe('Something went wrong. Please try again, or contact us on the Help page.');
  });
});
