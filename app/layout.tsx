import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import './partner.css'; // ต้องโหลดหลัง globals.css
import { getTheme } from '@/lib/theme-server';
import { themeCss } from '@/lib/theme';
import { getLang } from '@/lib/i18n-server';
import { LangProvider } from '@/components/site/LangProvider';
import { siteUrl } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const en = (await getLang()) === 'en';
  const title = en ? 'HorSure Maha Sarakham' : 'HorSure มหาสารคาม';
  const description = en
    ? 'Find dorms and houses for rent in Maha Sarakham: vacant rooms from dorm owners, houses from landlords and lease resales from students. Every poster is ID-verified.'
    : 'หาหอพักและบ้านเช่าในมหาสารคาม ห้องว่างจากเจ้าของหอ บ้านเช่าจากเจ้าของบ้าน และสัญญาขายต่อจากรุ่นพี่ ผู้ลงประกาศทุกรายยืนยันตัวตนแล้ว';
  return {
    // ลิงก์รูปแบบสั้น (/hero.jpg) ในตัวอย่างลิงก์จะต่อกับที่อยู่นี้ให้เป็นลิงก์เต็ม
    metadataBase: new URL(siteUrl()),
    title,
    description,
    // ตัวอย่างลิงก์ตอนแชร์ลง LINE/Facebook · หน้าประกาศตั้งของตัวเองทับ (app/(site)/p/[id]/page.tsx)
    openGraph: { type: 'website', siteName: title, title, description, locale: en ? 'en_US' : 'th_TH', images: ['/hero.jpg'] },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const css = themeCss(await getTheme());
  // ธีมที่ผู้ใช้เลือก (ขาว/ดำ) เก็บในคุกกี้ · ไม่ได้เลือก = ตามการตั้งค่าเครื่อง
  const pick = (await cookies()).get('theme')?.value;
  const mode = pick === 'light' || pick === 'dark' ? pick : undefined;
  const lang = await getLang();
  return (
    <html lang={lang} data-theme={mode}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet" />
        {/* สีและรูปที่แอดมินตั้งในแท็บ "หน้าตาเว็บ" */}
        {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      </head>
      <body><LangProvider lang={lang}>{children}</LangProvider></body>
    </html>
  );
}
