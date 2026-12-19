'use client';

import './globals.css';

/**
 * ข้อผิดพลาดที่ root layout (หน้านี้แทนทั้งเอกสาร จึงไม่มี LangProvider) → แสดงสองภาษาพร้อมกัน
 * ไม่แสดง error.message / stack · digest ใช้จับคู่กับ log ฝั่งเซิร์ฟเวอร์
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : null;
  return (
    <html lang="th">
      <body>
        <title>เกิดข้อผิดพลาด · Something went wrong</title>
        <div className="wrap" style={{ paddingTop: 32, paddingBottom: 32 }}>
          <div className="empty" role="alert">
            <h1 style={{ marginTop: 0 }}>ขออภัย เว็บโหลดไม่สำเร็จ</h1>
            <p>อาจเป็นปัญหาชั่วคราว กด &quot;ลองใหม่&quot; ถ้ายังไม่ได้ ติดต่อทีมงานที่หน้าขอความช่วยเหลือ</p>
            <p lang="en">Sorry, the site could not load. This may be temporary. Tap &quot;Try again&quot;, or contact us on the Help page.</p>
            {digest && <p className="note">รหัสอ้างอิง / Reference: {digest}</p>}
            <div className="btn-row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn" onClick={() => retry()}>ลองใหม่ / Try again</button>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- root layout พังอยู่ ใช้ลิงก์ธรรมดาโหลดใหม่ทั้งหน้า */}
              <a className="btn sec" href="/">หน้าแรก / Home</a>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
