import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ReportReview from '../components/site/review/ReportReview';
import { LangProvider } from '../components/site/LangProvider';
import type { Lang } from '../lib/i18n';

const html = (loggedIn: boolean, lang: Lang = 'th') =>
  renderToStaticMarkup(<LangProvider lang={lang}><ReportReview reviewId={7} next="/u/abc" loggedIn={loggedIn} /></LangProvider>);

describe('ปุ่มรายงานรีวิว', () => {
  it('ยังไม่ล็อกอิน = พาไปล็อกอินแล้วกลับมาหน้าประกาศ (แบบเดียวกับรายงานประกาศ)', () => {
    const out = html(false);
    expect(out).toContain('href="/login?next=%2Fu%2Fabc"');
    expect(out).not.toContain('<button');
  });
  it('ล็อกอินแล้ว = ปุ่มรายงาน สองภาษา', () => {
    expect(html(true)).toContain('รายงานรีวิวนี้');
    expect(html(true, 'en')).toContain('Report this review');
  });
});
