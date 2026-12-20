import { describe, expect, it } from 'vitest';
import { sections } from '@/lib/md';
import { PRIVACY_DEFAULT } from '@/lib/privacy-default';
import { TERMS_DEFAULT } from '@/lib/terms-default';
import { CONTACT_EMAIL } from '@/lib/config';

describe('ข้อความนโยบายและเงื่อนไข', () => {
  it('เงื่อนไขการใช้งานแยกได้ 12 หัวข้อ และมีเรื่องพาร์ทเนอร์ไม่เก็บค่านายหน้า', () => {
    const s = sections(TERMS_DEFAULT);
    expect(s.list).toHaveLength(12);
    const svc = s.list.find((x) => x.title.includes('บริการเสริม'));
    expect(svc?.body).toContain('ไม่เก็บค่านายหน้า');
    expect(svc?.body).toContain('ไม่ใช่คู่สัญญา');
  });
  it('ไม่มีรายการซ้อน (ตัวแปลงไม่รองรับ จะแสดงผิด)', () => {
    for (const src of [PRIVACY_DEFAULT, TERMS_DEFAULT]) expect(src).not.toMatch(/\n {2,}[-*]\s/);
    expect(PRIVACY_DEFAULT).not.toContain('- ###');
  });
  it('นโยบายเป็นฉบับที่ 3 ครอบคลุมพาร์ทเนอร์และลิงก์ไปเงื่อนไข', () => {
    expect(PRIVACY_DEFAULT).toContain('ฉบับที่ 3');
    expect(PRIVACY_DEFAULT).toContain('ข้อมูลพาร์ทเนอร์บริการเสริม');
    expect(PRIVACY_DEFAULT).toContain('](/terms)');
    expect(PRIVACY_DEFAULT).toContain('คุกกี้ภาษา');
  });
  it('ทั้งสองหน้ามีอีเมลติดต่อทีมงาน (ตรงกับ CONTACT_EMAIL)', () => {
    for (const src of [PRIVACY_DEFAULT, TERMS_DEFAULT]) expect(src).toContain(`](mailto:${CONTACT_EMAIL})`);
    expect(PRIVACY_DEFAULT).toContain('เวลาล่าสุดที่ใช้งาน');
  });
});
