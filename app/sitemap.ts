import type { MetadataRoute } from 'next';
import { getSitemapPosts } from '@/lib/public-cache';
import { buildSitemap, siteUrl } from '@/lib/seo';

/** สร้างใหม่อย่างมากชั่วโมงละครั้ง: Google มาอ่านบ่อยแค่ไหนก็ไม่ยิงฐานข้อมูลเพิ่ม */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // ฐานข้อมูลล่ม: ยังส่งหน้าหลักออกไป ดีกว่าส่ง error ให้ Google
  const posts = await getSitemapPosts().catch(() => []);
  return buildSitemap(siteUrl(), posts);
}
