import Link from 'next/link';
import { getT } from '@/lib/i18n-server';

/** ไม่พบหน้า/ประกาศ (รวมกรณีไม่มีสิทธิ์ดู ซึ่งตอบ 404 เหมือนกันเพื่อไม่บอกว่ามีอยู่) */
export default async function NotFound() {
  const { t } = await getT();
  return (
    <div className="wrap" style={{ paddingTop: 32, paddingBottom: 32 }}>
      <div className="empty">
        <h1 style={{ marginTop: 0 }}>{t('ไม่พบหน้านี้', 'Page not found')}</h1>
        <p>{t('ลิงก์อาจผิด หรือประกาศนี้ถูกปิด/ลบไปแล้ว', 'The link may be wrong, or this listing was closed or removed.')}</p>
        <div className="btn-row" style={{ justifyContent: 'center' }}>
          <Link className="btn" href="/">{t('กลับหน้าแรก', 'Back to home')}</Link>
          <Link className="btn sec" href="/support">{t('ขอความช่วยเหลือ', 'Get help')}</Link>
        </div>
      </div>
    </div>
  );
}
