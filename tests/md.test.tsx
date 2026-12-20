import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Policy, sections } from '../lib/md';
import { PRIVACY_DEFAULT } from '../lib/privacy-default';

const html = (src: string) => renderToStaticMarkup(<Policy src={src} />);

describe('นโยบาย markdown', () => {
  it('ไม่ยอมลิงก์ javascript: และไม่แปล HTML ดิบ', () => {
    const out = html('## ก\n[x](javascript:alert(1)) <script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(out).not.toContain('href="javascript');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<img');
  });
  it('ลิงก์ mailto ใช้ได้เฉพาะอีเมลจริง', () => {
    expect(html('[อีเมล](mailto:team@example.com)')).toContain('href="mailto:team@example.com"');
    expect(html('[x](mailto:a@b.com?subject=hi)')).not.toContain('href=');
    expect(html('[x](mailto:javascript:alert(1))')).not.toContain('href=');
  });
  it('ลิงก์ในเว็บและ https ใช้ได้', () => {
    const out = html('[ทีมงาน](/support) [pdpc](https://www.pdpc.or.th)');
    expect(out).toContain('href="/support"');
    expect(out).toContain('href="https://www.pdpc.or.th"');
  });
  it('หัวข้อ ## เป็นปุ่มย่อ · ตาราง · รายการ', () => {
    const out = html('นำ\n\n## หัวข้อ\n- a\n- **b**\n\n| h1 | h2 |\n|---|---|\n| c | d |');
    expect(out).toContain('<details class="pol-s"><summary>หัวข้อ</summary>');
    expect(out).toContain('<li><b>b</b></li>');
    expect(out).toContain('<td>d</td>');
  });
  it('ข้อความเริ่มต้นมีครบ 20 หัวข้อ', () => {
    expect(sections(PRIVACY_DEFAULT).list).toHaveLength(20);
  });
});
