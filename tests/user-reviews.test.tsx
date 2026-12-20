import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => React.createElement('a', { href, ...r }, children) };
});

import UserReviews from '@/components/site/review/UserReviews';
import { LangProvider } from '@/components/site/LangProvider';
import type { PublicReview } from '@/lib/public-cache';

const RV = (id: number, stars: number, o: Partial<PublicReview> = {}): PublicReview => ({
  id, author_label: 'ลูกค้าที่จองผ่านเว็บ', stars, body: `รีวิว ${id}`, hidden: false, post_label: `หอ ${id}`,
  created_at: '2026-12-02T05:00:00Z', updated_at: null, owner_reply: null, owner_reply_at: null, ...o,
});
const base = { lang: 'th' as const, subjectId: 'u-1', name: 'ป้าแดง', mine: null, loggedIn: false, isSubject: false, isAdmin: false, customer: false, next: '/u/u-1' };
const html = (p: Partial<Parameters<typeof UserReviews>[0]> = {}) =>
  renderToStaticMarkup(<LangProvider lang="th"><UserReviews {...base} reviews={[]} {...p} /></LangProvider>);

describe('รีวิวผู้ลงประกาศ (UserReviews)', () => {
  it('คะแนนเฉลี่ยรวมทุกประกาศ และบอกชื่อหอที่จอง', () => {
    const out = html({ reviews: [RV(1, 5), RV(2, 4), RV(3, 3, { post_label: 'บ้านสวน' })] });
    expect(out).toContain('รีวิวป้าแดง');
    expect(out).toContain('<b>4.0</b>');
    expect(out).toContain('3 รีวิว');
    expect(out).toContain('จองที่ บ้านสวน');
  });
  it('หน้าประกาศแสดงแค่ N รีวิว แล้วลิงก์ไปหน้าโปรไฟล์', () => {
    const out = html({ reviews: [RV(1, 5), RV(2, 5), RV(3, 5), RV(4, 5)], limit: 3 });
    expect(out).toContain('รีวิว 3');
    expect(out).not.toContain('รีวิว 4');
    expect(out).toContain('href="/u/u-1#reviews"');
    expect(out).toContain('ดูรีวิวทั้งหมด 4 รีวิว');
  });
  it('คนที่ไม่เคยจองกับผู้ลงประกาศ เขียนรีวิวไม่ได้ และมีลิงก์เข้าสู่ระบบกลับมาหน้าเดิม', () => {
    const out = html();
    expect(out).toContain('ยังไม่มีรีวิว');
    expect(out).toContain('href="/login?next=%2Fu%2Fu-1"');
    expect(out).not.toContain('ส่งรีวิว');
  });
  it('ลูกค้าที่เคยจองแล้วเห็นฟอร์มรีวิว', () => {
    expect(html({ loggedIn: true, customer: true })).toContain('ส่งรีวิว');
  });
  it('คนที่ถูกรีวิวไม่เห็นฟอร์ม แต่เห็นปุ่มตอบรีวิว', () => {
    const out = html({ loggedIn: true, isSubject: true, reviews: [RV(1, 5)] });
    expect(out).not.toContain('ส่งรีวิว');
    expect(out).toContain('ตอบกลับรีวิวนี้');
  });
});
