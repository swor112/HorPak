import { Suspense } from 'react';
import Header from '@/components/site/Header';
import Footer from '@/components/site/Footer';
import SupportWidget from '@/components/site/SupportWidget';
import ActivityPing from '@/components/site/ActivityPing';
import OnlineNow from '@/components/site/OnlineNow';

/* หน้าเว็บจริงทุกหน้าใช้หัวและท้ายเดียวกัน (ต้นแบบที่ /demo ไม่ใช้) */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <OnlineNow />
      <main>{children}</main>
      <Footer />
      {/* usePathname อาจ suspend ในหน้าที่มี param ไม่รู้ล่วงหน้า (ดู docs use-pathname) */}
      <Suspense fallback={null}><SupportWidget /></Suspense>
      <ActivityPing />
    </>
  );
}
