import type { Metadata } from 'next';
import './globals.css';
import { getTheme } from '@/lib/theme-server';
import { themeCss } from '@/lib/theme';

export const metadata: Metadata = {
  title: 'หอชัวร์ มหาสารคาม',
  description: 'หาหอพักในมหาสารคาม ห้องว่างจากเจ้าของหอ และสัญญาขายต่อจากรุ่นพี่ ผู้ลงประกาศทุกรายยืนยันตัวตนแล้ว',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const css = themeCss(await getTheme());
  return (
    <html lang="th">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet" />
        {/* สีและรูปที่แอดมินตั้งในแท็บ "หน้าตาเว็บ" */}
        {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      </head>
      <body>{children}</body>
    </html>
  );
}
