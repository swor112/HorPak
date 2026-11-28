import Header from '@/components/site/Header';
import Footer from '@/components/site/Footer';

/* หน้าเว็บจริงทุกหน้าใช้หัวและท้ายเดียวกัน (ต้นแบบที่ /demo ไม่ใช้) */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main>{children}</main>
      <Footer />
    </>
  );
}
