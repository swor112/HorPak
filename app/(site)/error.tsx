'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useT } from '@/components/site/LangProvider';

/**
 * หน้าเกิดข้อผิดพลาดของหน้าเว็บจริง (หัว/ท้ายเว็บยังอยู่)
 * ไม่แสดง error.message / stack ให้ผู้ใช้เห็น · production ส่งมาแค่ digest ไว้จับคู่กับ log ฝั่งเซิร์ฟเวอร์
 */
export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useT();
  const digest = error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : null;
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="wrap" style={{ paddingTop: 16, paddingBottom: 32 }}>
      <div className="empty" role="alert">
        <h1 style={{ marginTop: 0 }}>{t('ขออภัย หน้านี้โหลดไม่สำเร็จ', 'Sorry, this page could not load')}</h1>
        <p>{t('อาจเป็นปัญหาชั่วคราว กด "ลองใหม่" ถ้ายังไม่ได้ ติดต่อทีมงานที่หน้าขอความช่วยเหลือ', 'This may be temporary. Tap "Try again". If it keeps happening, contact us on the Help page.')}</p>
        {digest && <p className="note">{t('รหัสอ้างอิง', 'Reference')}: {digest}</p>}
        <div className="btn-row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn" onClick={() => retry()}>{t('ลองใหม่', 'Try again')}</button>
          <Link className="btn sec" href="/">{t('กลับหน้าแรก', 'Back to home')}</Link>
          <Link className="btn sec" href="/support">{t('ขอความช่วยเหลือ', 'Get help')}</Link>
        </div>
      </div>
    </div>
  );
}
