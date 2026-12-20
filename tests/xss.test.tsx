// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Post, Room, Settings } from '@/lib/db';
import type { PublicReview } from '@/lib/public-cache';

/*
 * ข้อ 7 (XSS): ข้อความที่ผู้ใช้/แอดมินพิมพ์ต้องออกมาเป็นตัวหนังสือ และลิงก์จากข้อมูลต้องไม่เป็น javascript: / data: / เว็บอื่น
 * ทุกเคสตรวจผล HTML จริงที่ React render (ไม่ใช่แค่อ่านโค้ด)
 */
const XSS = '<script>alert(1)</script>';
const IMG = '<img src=x onerror=alert(1)>';

/** ไม่มีแท็กที่สั่งรันได้หลุดออกมา และข้อความที่ใส่ไปยังอยู่ในรูปตัวหนังสือ */
const expectInert = (html: string) => {
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/<img[^>]*onerror/i);
  expect(html).not.toMatch(/href="\s*(javascript|data|vbscript):/i);
  expect(html).not.toMatch(/src="\s*(javascript|data):/i);
};

/* ---------- ของปลอม: ไม่ยิงฐานข้อมูล ไม่พึ่ง Next router ---------- */
let post: Post | null = null;
let reviews: PublicReview[] = [];
let notifs: unknown[] = [];

vi.mock('@/lib/public-cache', () => ({
  getPublicPost: () => Promise.resolve(post),
  getUserReviews: () => Promise.resolve(reviews),
  REVIEW_COLS: '*',
  getLockedRoomIds: () => Promise.resolve([] as number[]),
  getSettings: () => Promise.resolve({ booking_rate: 0.03, booking_pay_min: 30, reserve_hold_h: 48, open_hour: 0, close_hour: 24, max_active_requests: 2, rerequest_cooldown_h: 0 } as Settings),
  getAmenityRows: () => Promise.resolve([]),
  getThemeCached: () => Promise.resolve(null),
}));
vi.mock('@/lib/amenities-server', () => ({ getAmenities: async () => ({ labels: {}, all: [] }) }));
vi.mock('@/lib/supabase/server', () => ({ getMe: async () => ({ sb: {}, user: null, profile: null, aal: null }) }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    rpc: () => Promise.resolve({ data: 0, error: null }),
    from() {
      const b = { select: () => b, order: () => b, limit: () => b, then: (res: (v: unknown) => unknown) => Promise.resolve({ data: notifs, error: null }).then(res) };
      return b;
    },
  }),
}));
vi.mock('@/lib/i18n-server', async () => {
  const { tr } = await import('@/lib/i18n');
  return { getT: async () => ({ lang: 'th', t: tr('th') }), getLang: async () => 'th' };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error('NEXT_NOT_FOUND'); },
}));
vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: ({ scroll: _s, prefetch: _p, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { scroll?: boolean; prefetch?: boolean }) => React.createElement('a', p) };
});

import PostCard from '@/components/site/PostCard';
import NotifBell from '@/components/site/NotifBell';
import ReviewReply from '@/components/site/review/ReviewReply';
import PostPage from '@/app/(site)/p/[id]/page';
import SiteError from '@/app/(site)/error';
import { LangProvider } from '@/components/site/LangProvider';
import { Policy } from '@/lib/md';
import { themeCss } from '@/lib/theme';

const R = (o: Partial<Room> = {}): Room => ({
  id: 11, post_id: 1, room_no: XSS, floor: 1, is_air: true, month_price: 3000, term_price: null,
  deposit: 3000, extra_cost: 0, ask_price: null, status: 'available', bedrooms: null, ...o,
});
const P = (o: Partial<Post> = {}): Post => ({
  id: 1, owner_id: 'o1', kind: 'rent', area: 'mu', zone: XSS, dorm_name: XSS, poster_name: IMG, map_url: 'javascript:alert(1)',
  distance_text: XSS, water_rate: 18, elec_rate: 8, perk: XSS, contract_end: null, has_document: false, resale_paid: false,
  status: 'active', created_at: '2026-12-01T05:00:00Z', description: `${XSS}\n${IMG}`, amenities: [], amenities_no: [],
  gender: 'mixed', admin_hidden: false, admin_reason: null, rooms: [R()], post_photos: [], ...o,
});
const RV = (o: Partial<PublicReview> = {}): PublicReview => ({
  id: 7, author_label: XSS, stars: 5, body: `${XSS} ${IMG}`, hidden: false, post_label: XSS, created_at: '2026-12-02T05:00:00Z',
  updated_at: null, owner_reply: `${XSS} [x](javascript:alert(1))`, owner_reply_at: '2026-12-03T05:00:00Z', ...o,
});

describe('XSS: การ์ดประกาศ (PostCard)', () => {
  it('ชื่อหอ/โซน/ข้อความผู้ลงประกาศออกเป็นตัวหนังสือ', () => {
    const html = renderToStaticMarkup(<LangProvider lang="th"><PostCard p={P()} rooms={[R()]} lockedSet={new Set()} liked={false} uid={null} /></LangProvider>);
    expectInert(html);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('XSS: หน้าประกาศ (รายละเอียด รีวิว คำตอบรีวิว ลิงก์แผนที่)', () => {
  afterEach(() => { post = null; reviews = []; });
  it('ทุกช่องที่ผู้ใช้พิมพ์เป็นตัวหนังสือ และ map_url javascript: ถูกแทนด้วยลิงก์ Google Maps', async () => {
    post = P();
    reviews = [RV()];
    const el = await PostPage({ params: Promise.resolve({ id: '1' }), searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(<LangProvider lang="th">{el}</LangProvider>);
    expectInert(html);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toMatch(/href="[^"]*javascript:/i); // ข้อความ javascript: ในคำตอบรีวิวเป็นแค่ตัวหนังสือ
    expect(html).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=');
  });
  it('map_url ที่เป็น Google Maps จริงใช้ได้ตามเดิม', async () => {
    post = P({ map_url: 'https://maps.app.goo.gl/abc123' });
    const el = await PostPage({ params: Promise.resolve({ id: '1' }), searchParams: Promise.resolve({}) });
    expect(renderToStaticMarkup(<LangProvider lang="th">{el}</LangProvider>)).toContain('href="https://maps.app.goo.gl/abc123"');
  });
});

describe('XSS: คำตอบรีวิว (ReviewReply)', () => {
  it('คำตอบของเจ้าของประกาศไม่แปลเป็น HTML/ลิงก์', () => {
    const html = renderToStaticMarkup(<LangProvider lang="th"><ReviewReply reviewId={1} reply={`${XSS} [x](javascript:alert(1))`} replyAt="2026-12-03T05:00:00Z" isOwner={false} /></LangProvider>);
    expectInert(html);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('XSS: หน้านโยบาย markdown (lib/md.tsx)', () => {
  const html = (src: string) => renderToStaticMarkup(<Policy src={src} />);
  it('HTML ดิบเป็นตัวหนังสือ', () => {
    const out = html(`## ${XSS}\n${XSS} ${IMG}\n- ${XSS}\n| ${XSS} | b |\n|---|---|\n| ${IMG} | d |`);
    expectInert(out);
    expect(out).toContain('&lt;script&gt;');
  });
  it('ลิงก์อันตรายถูกตัดเหลือแค่ข้อความ', () => {
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', '//evil.com', '/\\evil.com', '/%2F/evil.com/../..//evil.com', 'http://evil.com', 'https:/\\evil.com', '%2F%2Fevil.com']) {
      const out = html(`[กด](${bad})`);
      expectInert(out);
      expect(out, bad).not.toMatch(/<a /);
      expect(out).toContain('กด');
    }
  });
  it('ลิงก์ในเว็บและ https ยังใช้ได้', () => {
    const out = html('[a](/support) [b](https://www.pdpc.or.th/x?y=1) [c](/privacy#s2)');
    expect(out).toContain('href="/support"');
    expect(out).toContain('href="https://www.pdpc.or.th/x?y=1"');
    expect(out).toContain('href="/privacy#s2"');
  });
});

describe('XSS: CSS ธีมใน <style> (lib/theme.ts)', () => {
  it('สี/รูปที่ไม่ผ่านรูปแบบไม่ถูกแทรก', () => {
    for (const c of ['red;}</style><script>alert(1)</script>', '#1a5fd0;background:url(javascript:alert(1))', '#12345g', 'expression(alert(1))']) {
      expect(themeCss({ primary_color: c, hero_title: null, hero_sub: null, hero_path: null })).toBe('');
    }
    expect(themeCss({ primary_color: '#1a5fd0', hero_title: XSS, hero_sub: XSS, hero_path: '"); } </style><script>alert(1)</script>' })).toBe('');
    expect(themeCss({ primary_color: '#1a5fd0', hero_title: null, hero_sub: null, hero_path: 'site/hero-1234567890.jpg");}' })).toBe('');
  });
  it('ค่าที่ถูกต้องยังทำงาน', () => {
    const css = themeCss({ primary_color: '#15803D', hero_title: null, hero_sub: null, hero_path: 'site/hero-1234567890.jpg' });
    expect(css).toMatch(/^:root\{--p:light-dark\(#15803d,#[0-9a-f]{6}\);/);
    expect(css).toContain('site-assets/site/hero-1234567890.jpg');
    expect(css).not.toMatch(/<|>/);
  });
});

/* ---------- กระดิ่งแจ้งเตือน: ต้อง mount จริงเพราะโหลดรายการหลังกดเปิด ---------- */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement | null = null;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); }); };

describe('XSS: แจ้งเตือน (NotifBell)', () => {
  afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; notifs = []; });
  it('หัวข้อ/เนื้อหาเป็นตัวหนังสือ · ลิงก์ที่ไม่ใช่ path ในเว็บไม่กลายเป็นลิงก์', async () => {
    const bad = ['javascript:alert(1)', 'data:text/html,x', '//evil.com', '/\\evil.com', '/\t/evil.com', 'https://evil.com'];
    notifs = [
      ...bad.map((link, i) => ({ id: i + 1, kind: 'admin', title: XSS, body: IMG, link, created_at: '2026-12-18T00:00:00Z' })),
      { id: 99, kind: 'booking', title: 'ok', body: null, link: '/mine?x=1', created_at: '2026-12-18T00:00:00Z' },
    ];
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<LangProvider lang="th"><NotifBell unread={1} seenAt={null} /></LangProvider>); });
    await flush();
    await act(async () => { host!.querySelector('button')!.click(); });
    await flush();
    expect(host.querySelectorAll('.bell-l li')).toHaveLength(bad.length + 1);
    expect(host.querySelector('script')).toBeNull();
    expect(host.querySelector('.bell-l img')).toBeNull();
    expect(host.querySelector('.bell-l b')!.textContent).toBe(XSS);
    const hrefs = [...host.querySelectorAll('.bell-l a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/mine?x=1']);
  });
});

describe('ข้อ 20: หน้า error ไม่แสดงข้อความดิบ', () => {
  it('ไม่มี error.message / stack · มีปุ่มลองใหม่สองภาษา', () => {
    const e = Object.assign(new Error('relation "public.payments" does not exist at /var/task/secret.js:12'), { digest: 'abc123' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const lang of ['th', 'en'] as const) {
      const html = renderToStaticMarkup(<LangProvider lang={lang}><SiteError error={e} retry={() => {}} /></LangProvider>);
      expect(html).not.toContain('payments');
      expect(html).not.toContain('secret.js');
      expect(html).toContain('abc123');
      expect(html).toContain(lang === 'en' ? 'Try again' : 'ลองใหม่');
    }
  });
});
