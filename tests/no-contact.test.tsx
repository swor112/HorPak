import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import NoContactNotice from '@/components/site/NoContactNotice';
import { sections } from '@/lib/md';
import { CLAIM_DAYS, claimOpen } from '@/lib/no-contact';
import { TERMS_DEFAULT } from '@/lib/terms-default';

const H = 3_600_000;
describe('ค่าเสียเวลาเมื่อติดต่อผู้จองไม่ได้', () => {
  it('ข้อความใช้จำนวนชั่วโมงจากการตั้งค่า', () => {
    expect(renderToStaticMarkup(<NoContactNotice holdH={48} lang="th" />)).toContain('ภายใน 48 ชั่วโมงหลังจอง');
    expect(renderToStaticMarkup(<NoContactNotice lang="en" />)).toContain('within 72 hours');
  });
  it('แสดงให้ผู้ลงประกาศทุกแบบ แต่ไม่แสดงในหน้าพาร์ทเนอร์', () => {
    for (const f of ['app/(site)/post/new/page.tsx', 'app/(site)/post/[id]/edit/page.tsx', 'app/(site)/seller/page.tsx'])
      expect(readFileSync(f, 'utf8')).toContain('<NoContactNotice');
    expect(readFileSync('app/(site)/services/join/page.tsx', 'utf8')).not.toContain('NoContactNotice');
  });
  it('ปุ่มแจ้งหายหลังพ้นกำหนด', () => {
    const at = '2026-12-23T00:00:00Z', t0 = +new Date(at);
    expect(claimOpen(at, 72, t0 + (72 + CLAIM_DAYS * 24) * H)).toBe(true);
    expect(claimOpen(at, 72, t0 + (72 + CLAIM_DAYS * 24 + 25) * H)).toBe(false);
  });
  it('เงื่อนไขข้อ 5 ตรงกับข้อความในเว็บ', () => {
    const s5 = sections(TERMS_DEFAULT).list.find((x) => x.title.includes('การคืนค่าจอง'))!.body;
    expect(s5).toContain('ไม่รวมพาร์ทเนอร์บริการเสริม');
    expect(s5).toContain(`ภายใน ${CLAIM_DAYS} วันหลังครบเวลาติดจอง`);
    expect(TERMS_DEFAULT).toContain('ฉบับที่ 8 ');
  });
});
