import { unstable_cache } from 'next/cache';
import { createPublicClient } from '@/lib/supabase/public';
import { getAmenities } from '@/lib/amenities-server';
import { POST_SELECT, type Post } from '@/lib/db';
import type { SiteTheme } from '@/lib/theme';

/** ข้อมูลสาธารณะที่ทุกคนเห็นเหมือนกัน แคชไว้สั้นๆ ฝั่งเซิร์ฟเวอร์
 *  คนเปิดหน้าแรกพร้อมกันเป็นพันคน ฐานข้อมูลยังถูกถามแค่ครั้งเดียวต่อรอบแคช
 *  แลกกับข้อมูลช้าได้ไม่เกินเวลาที่ตั้งไว้ด้านล่าง (ประกาศใหม่ขึ้นหน้าแรกภายใน 15 วินาที) */
export const CACHE_SECONDS = { posts: 15, settings: 60 } as const;

/** กันดึงประกาศมากเกินในครั้งเดียว (ใหม่สุดก่อน) · ถ้าประกาศเกินนี้ให้ย้ายการกรองไปทำในฐานข้อมูล */
export const MAX_POSTS = 500;

export type PostFilter = { area?: 'city' | 'mu'; zone?: string; kind?: 'rent' | 'resale'; g?: 'female' | 'male'; am?: string[] };

export const getActivePosts = unstable_cache(
  async (f: PostFilter): Promise<{ data: Post[] | null; error: boolean }> => {
    const sb = createPublicClient();
    let q = sb.from('posts').select(POST_SELECT).eq('status', 'active').eq('admin_hidden', false);
    if (f.area) q = q.eq('area', f.area);
    if (f.zone) q = q.eq('zone', f.zone);
    if (f.kind) q = q.eq('kind', f.kind);
    if (f.g) q = q.in('gender', [f.g, 'mixed']);
    if (f.am?.length) q = q.contains('amenities', f.am);
    const { data, error } = await q.order('created_at', { ascending: false }).limit(MAX_POSTS);
    // error: ไม่แคชผลที่พัง (โยนออกไป) เพื่อให้คำขอถัดไปลองใหม่
    if (error) throw new Error(error.message);
    return { data: data as unknown as Post[], error: false };
  },
  ['active-posts-v1'],
  { revalidate: CACHE_SECONDS.posts, tags: ['posts'] },
);

/** ห้องที่ถูกล็อก (มีคนกำลังจอง) · เปลี่ยนเร็ว จึงแคชสั้นเท่าประกาศ */
export const getLockedRoomIds = unstable_cache(
  async (): Promise<number[]> => {
    const { data, error } = await createPublicClient().rpc('locked_room_ids');
    if (error) throw new Error(error.message);
    return (data as number[] | null) ?? [];
  },
  ['locked-rooms-v1'],
  { revalidate: CACHE_SECONDS.posts, tags: ['posts'] },
);

export const getAmenitiesCached = unstable_cache(
  async () => getAmenities(createPublicClient()),
  ['amenities-v1'],
  { revalidate: CACHE_SECONDS.settings, tags: ['amenities'] },
);

export const getThemeCached = unstable_cache(
  async (): Promise<SiteTheme | null> => {
    const { data, error } = await createPublicClient().from('site_theme').select('primary_color,hero_title,hero_sub,hero_path').maybeSingle();
    if (error) throw new Error(error.message);
    return (data as SiteTheme | null) ?? null;
  },
  ['site-theme-v1'],
  { revalidate: CACHE_SECONDS.settings, tags: ['theme'] },
);
