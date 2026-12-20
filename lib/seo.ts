import type { MetadataRoute } from 'next';
import { photoUrl, roomPrice, type Post } from './db';
import { KIND_L, pick, place, type Lang } from './i18n';

/**
 * ที่อยู่หลักของเว็บ ใช้ทำลิงก์เต็มใน sitemap, robots และตัวอย่างลิงก์ตอนแชร์ (LINE/Facebook)
 * - ตั้ง NEXT_PUBLIC_SITE_URL ได้ถ้ามีโดเมนของตัวเอง
 * - ไม่ตั้ง: บน Vercel ใช้โดเมน production ของโปรเจกต์ (ย้ายโดเมนแล้วตามให้เอง) · นอก Vercel ใช้โดเมนเดิม
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const own = env.NEXT_PUBLIC_SITE_URL?.trim();
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const url = own || (vercel ? `https://${vercel}` : 'https://horpak-beta.vercel.app');
  return url.replace(/\/+$/, '');
}

/** หน้าที่ไม่ควรขึ้นผลค้นหา: ข้อมูลส่วนตัว หลังบ้าน ฟอร์ม และต้นแบบที่เป็นข้อมูลตัวอย่าง */
export const NO_INDEX_PATHS = ['/admin', '/account', '/mine', '/seller', '/saved', '/login', '/verify', '/welcome', '/support', '/post/', '/auth/', '/demo'];

/** หน้าสาธารณะที่ไม่ใช่ประกาศ */
const STATIC_PAGES: { path: string; freq: 'daily' | 'weekly' | 'monthly'; priority: number }[] = [
  { path: '', freq: 'daily', priority: 1 },
  { path: '/services', freq: 'weekly', priority: 0.6 },
  { path: '/terms', freq: 'monthly', priority: 0.2 },
  { path: '/privacy', freq: 'monthly', priority: 0.2 },
];

/** รายการลิงก์ใน sitemap.xml: หน้าหลัก + ทุกประกาศที่เปิดอยู่และไม่ถูกซ่อน */
export function buildSitemap(base: string, posts: Pick<Post, 'id' | 'created_at' | 'status' | 'admin_hidden'>[], now = new Date()): MetadataRoute.Sitemap {
  const pages: MetadataRoute.Sitemap = STATIC_PAGES.map((s) => ({ url: `${base}${s.path}`, lastModified: now, changeFrequency: s.freq, priority: s.priority }));
  const listings: MetadataRoute.Sitemap = posts
    .filter((p) => p.status === 'active' && !p.admin_hidden)
    .sort((a, b) => b.id - a.id)
    .map((p) => ({ url: `${base}/p/${p.id}`, lastModified: new Date(p.created_at), changeFrequency: 'daily', priority: 0.8 }));
  return [...pages, ...listings];
}

const cut = (s: string, n: number) => {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1).trimEnd()}…` : one;
};

/** ข้อความตัวอย่างลิงก์ของประกาศ (ชื่อ คำอธิบาย รูปปก) ตอนแชร์หรือขึ้นผลค้นหา */
export function postMeta(p: Post, lang: Lang) {
  const t = (th: string, en: string) => (lang === 'en' ? en : th);
  const site = t('หอชัวร์ มหาสารคาม', 'HorSure Maha Sarakham');
  const kind = pick(lang, KIND_L[p.kind]);
  const zone = place(lang, p.zone);
  const open = p.rooms.filter((r) => r.status === 'available');
  const prices = (open.length ? open : p.rooms).map((r) => roomPrice(p, r)).filter((n) => n > 0);
  const min = prices.length ? Math.min(...prices) : 0;
  const price = !min ? ''
    : p.kind === 'resale' ? t(`ราคา ฿${min.toLocaleString('th-TH')}`, `฿${min.toLocaleString('en-US')}`)
    : t(`เริ่ม ฿${min.toLocaleString('th-TH')}/เดือน`, `from ฿${min.toLocaleString('en-US')}/mo`);
  const unit = p.kind === 'house' ? t('หลัง', 'houses') : t('ห้อง', 'rooms');
  const vacancy = open.length ? t(`ว่าง ${open.length} ${unit}`, `${open.length} ${unit} available`) : t('ตอนนี้เต็ม', 'currently full');

  const title = [p.dorm_name, `${kind} ${zone}`, price].filter(Boolean).join(' · ') + ` | ${site}`;
  const facts = [`${kind} ${t('โซน', 'in')} ${zone} ${t('มหาสารคาม', 'Maha Sarakham')}`, price, vacancy, p.distance_text].filter(Boolean).join(' · ');
  const description = cut(p.description ? `${facts} — ${p.description}` : `${facts}. ${t('ผู้ลงประกาศยืนยันตัวตนแล้ว', 'ID-verified poster')}`, 180);
  const cover = [...p.post_photos].sort((a, b) => a.sort - b.sort)[0];
  return { title, description, image: cover ? photoUrl(cover.path) : '/hero.jpg', indexable: p.status === 'active' && !p.admin_hidden };
}
