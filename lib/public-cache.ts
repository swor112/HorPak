import { unstable_cache } from 'next/cache';
import { createClient as createSbClient } from '@supabase/supabase-js';
import { POST_SELECT, must, type Post, type Settings } from './db';
import type { SiteTheme } from './theme';
import type { Amenity } from './amenities';
import { DEFAULT_CATEGORIES, type ServiceCategory, type ServicePartner } from './services';
import { timeoutFetch } from './supabase/timeout-fetch';

/*
 * แคชข้อมูลสาธารณะ (ข้อมูลที่ทุกคนเห็นเหมือนกัน) ไว้ฝั่งเซิร์ฟเวอร์ชั่วครู่
 * ไม่ต้องยิงฐานข้อมูลทุกครั้งที่มีคนเปิดหน้า: 1,000 คนเปิดหน้าแรกพร้อมกัน ฐานข้อมูลทำงานแค่ครั้งเดียวต่อรอบแคช
 *
 * - อ่านด้วยสิทธิ์ผู้ใช้ทั่วไป (anon) เสมอ ไม่แนบคุกกี้ → ไม่มีข้อมูลส่วนตัวของใครหลุดเข้าแคช
 * - ถ้าฐานข้อมูลตอบ error จะโยน error ออกไป ไม่เก็บผลเสียไว้ในแคช (รอบหน้าลองใหม่)
 * - ข้อมูลที่เปลี่ยนแล้วต้องเห็นทันที (ของเจ้าของโพสต์, แอดมิน, การจองของฉัน) ยังอ่านสดจากฐานข้อมูลตามเดิม
 */

const anon = () =>
  createSbClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: timeoutFetch() },
  });

/** ประกาศที่เปิดอยู่ทั้งหมด (หน้าแรกกรองต่อเองในหน่วยความจำ) · 30 วินาที */
export const getActivePosts = unstable_cache(
  async () => must(await anon().from('posts').select(POST_SELECT).eq('status', 'active').eq('admin_hidden', false)) as unknown as Post[],
  ['public-active-posts'],
  { revalidate: 30, tags: ['public', 'posts'] },
);

/** โพสต์เดียวตามสิทธิ์ผู้ใช้ทั่วไป (null = ไม่เปิดให้คนทั่วไปเห็น) · 30 วินาที */
export const getPublicPost = unstable_cache(
  async (id: number) => must(await anon().from('posts').select(POST_SELECT).eq('id', id).maybeSingle()) as unknown as Post | null,
  ['public-post'],
  { revalidate: 30, tags: ['public', 'posts'] },
);

/** ห้องที่ถูกล็อกรอชำระ · 10 วินาที (ฐานข้อมูลยังกันจองซ้ำเองตอนกดจอง) */
export const getLockedRoomIds = unstable_cache(
  async () => (must(await anon().rpc('locked_room_ids')) as number[] | null) ?? [],
  ['public-locked-rooms'],
  { revalidate: 10, tags: ['public', 'locks'] },
);

/** ตั้งค่าระบบ (ค่าจอง %, เวลาชำระ) · 60 วินาที */
export const getSettings = unstable_cache(
  async () => must(await anon().from('app_settings').select('*').single()) as Settings,
  ['public-settings'],
  { revalidate: 60, tags: ['public', 'settings'] },
);

/** หน้าตาเว็บ · 60 วินาที */
export const getThemeCached = unstable_cache(
  async () => (must(await anon().from('site_theme').select('primary_color,hero_title,hero_sub,hero_path').maybeSingle()) as SiteTheme | null) ?? null,
  ['public-theme'],
  { revalidate: 60, tags: ['public', 'theme'] },
);

/** หมวดบริการเสริมที่เปิดอยู่ (แอดมินจัดการเอง) · 60 วินาที · โหลดไม่ได้ใช้หมวดตั้งต้น */
export const getServiceCategories = unstable_cache(
  async () => ((must(await anon().from('service_categories').select('key,th,en,sub_th,sub_en,icon,photo_path,price_from,sort,active')
    .eq('active', true).order('sort').order('key')) as ServiceCategory[] | null) ?? DEFAULT_CATEGORIES),
  ['public-service-categories'],
  { revalidate: 60, tags: ['public', 'services'] },
);
/** เหมือน getServiceCategories แต่ไม่ throw (ใช้ในหัวเว็บทุกหน้า) */
export const getServiceCategoriesSafe = () => getServiceCategories().catch(() => DEFAULT_CATEGORIES);

/** พาร์ทเนอร์บริการเสริมที่เปิดแสดง · 60 วินาที */
export const getServicePartners = unstable_cache(
  async () => {
    const sb = anon();
    const [list, names] = await Promise.all([
      sb.from('service_partners').select('id,service,name,detail,price_text,zones,phone,line_id,facebook,sort,active,shop_photo,work_photos').eq('active', true).order('sort').order('id'),
      sb.rpc('partner_owner_names'),
    ]);
    // โหลดชื่อไม่ได้ → แสดงการ์ดต่อโดยไม่มีชื่อ
    const by = new Map(((names.data ?? []) as { id: number; owner_name: string }[]).map((n) => [n.id, n.owner_name]));
    return ((must(list) as ServicePartner[] | null) ?? []).map((p) => ({ ...p, owner_name: by.get(p.id) ?? null }));
  },
  ['public-service-partners-v3'],
  { revalidate: 60, tags: ['public', 'services'] },
);

/** รายการสิ่งอำนวยความสะดวก · 60 วินาที */
export const getAmenityRows = unstable_cache(
  async () => (must(await anon().from('amenities').select('key,label,sort,active').order('sort').order('key')) as Amenity[] | null) ?? [],
  ['public-amenities'],
  { revalidate: 60, tags: ['public', 'amenities'] },
);

export type PublicReview = {
  id: number; author_label: string; stars: number; body: string; hidden: boolean; post_label: string | null;
  created_at: string; updated_at: string | null; owner_reply: string | null; owner_reply_at: string | null;
};
export const REVIEW_COLS = 'id,author_label,stars,body,hidden,post_label,created_at,updated_at,owner_reply,owner_reply_at';

/** รีวิวที่แสดงต่อสาธารณะของผู้ลงประกาศคนหนึ่ง (รีวิวติดตัวบุคคล ไม่หายเมื่อโพสต์ปิด) · 30 วินาที */
export const getUserReviews = unstable_cache(
  async (userId: string) =>
    (must(await anon().from('reviews').select(REVIEW_COLS)
      .eq('subject_id', userId).eq('hidden', false).order('created_at', { ascending: false }).limit(200)) as PublicReview[] | null) ?? [],
  ['public-user-reviews'],
  { revalidate: 30, tags: ['public', 'reviews'] },
);

export type Rating = { avg: number; count: number };
/** คะแนนรวมของผู้ลงประกาศทุกคน (ใช้ทำดาวบนการ์ดประกาศ) · 30 วินาที · คืนเป็น object (Map แคชไม่ได้) */
export const getUserRatings = unstable_cache(
  async () => {
    const rows = (must(await anon().from('user_ratings').select('user_id,avg,count')) as { user_id: string; avg: number; count: number }[] | null) ?? [];
    return Object.fromEntries(rows.map((r) => [r.user_id, { avg: Number(r.avg), count: Number(r.count) }])) as Record<string, Rating>;
  },
  ['public-user-ratings'],
  { revalidate: 30, tags: ['public', 'reviews'] },
);

export type PublicProfile = { id: string; name: string; verified: boolean; since: string; active_posts: number };
/** ข้อมูลสาธารณะของผู้ลงประกาศ (หน้า /u/[id]) · null = ไม่ใช่ผู้ลงประกาศ · 60 วินาที */
export const getPublicProfile = unstable_cache(
  async (userId: string) => (must(await anon().rpc('public_profile', { p_user: userId })) as PublicProfile | null) ?? null,
  ['public-profile'],
  { revalidate: 60, tags: ['public', 'posts', 'reviews'] },
);

/** หน้าแบบข้อความที่แอดมินแก้ได้ (เช่น นโยบายความเป็นส่วนตัว) · 5 นาที */
export const getSitePage = unstable_cache(
  async (key: string) => must(await anon().from('site_pages').select('body,updated_at').eq('key', key).maybeSingle()) as { body: string; updated_at: string } | null,
  ['public-site-page'],
  { revalidate: 300, tags: ['public', 'pages'] },
);

/** ประกาศสำหรับ sitemap.xml (เฉพาะเลขประกาศและวันที่) · 1 ชั่วโมง · ประกาศใหม่/ถูกซ่อน ล้างแคชผ่านแท็ก posts */
export const getSitemapPosts = unstable_cache(
  async () => (must(await anon().from('posts').select('id,created_at,status,admin_hidden').eq('status', 'active').eq('admin_hidden', false)) as
    Pick<Post, 'id' | 'created_at' | 'status' | 'admin_hidden'>[] | null) ?? [],
  ['public-sitemap-posts'],
  { revalidate: 3600, tags: ['public', 'posts'] },
);
