import SiteHeader from '@/components/demo/SiteHeader';
import ListView from '@/components/demo/ListView';
import PostView from '@/components/demo/PostView';
import SiteFooter from '@/components/demo/SiteFooter';
import LegacyMount from '@/components/demo/LegacyMount';

/**
 * หน้าเว็บยังเป็นหน้าเดียวเหมือนต้นแบบ: ทุกหน้าจอเป็น <section> ที่สลับซ่อน/แสดง
 * โครงหน้าอยู่ใน components/ ส่วนเนื้อหาที่เปลี่ยนตามข้อมูลเติมโดย legacy/ (ดู README)
 */
export const metadata = { title: 'ต้นแบบ · หอชัวร์ มหาสารคาม' };

export default function Demo() {
  return (
    <>
      <SiteHeader />
      <main>
        <ListView />
        <section id="v-detail" className="hide"><div className="wrap" id="detail"></div></section>
        <PostView />
        <section id="v-seller" className="hide"><div className="wrap form" id="seller"></div></section>
        <section id="v-mine" className="hide"><div className="wrap form" id="mine"></div></section>
        <section id="v-admin" className="hide"><div className="wrap form" id="admin"></div></section>
      </main>
      <SiteFooter />
      <LegacyMount />
    </>
  );
}
