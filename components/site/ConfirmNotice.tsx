import { CONFIRM_DAYS_DEFAULT } from '@/lib/confirm';
import { tr, type Lang } from '@/lib/i18n';

/** แจ้งในฟอร์มลงประกาศ/แก้ไข: ต้องกดยืนยันสถานะห้องทุก N วัน ไม่กด = ปิดเป็นส่วนตัว */
export default function ConfirmNotice({ days = CONFIRM_DAYS_DEFAULT, lang }: { days?: number; lang: Lang }) {
  const t = tr(lang);
  return (
    <div className="confirm-box" role="note" style={{ textAlign: 'left' }}>
      <h2 style={{ fontSize: '1.1rem' }}>{t(`⚠ ต้องเข้ามากดยืนยันสถานะห้องทุก ${days} วัน`, `⚠ Confirm your room status every ${days} days`)}</h2>
      <p>{t(
        `หลังลงประกาศ เข้าเมนู "ประกาศของฉัน" แล้วกดปุ่มแดง "ยืนยันสถานะห้อง" อย่างน้อยทุก ${days} วัน (กดครั้งเดียวยืนยันทุกห้อง ไม่ต้องแก้ทีละห้อง)`,
        `After posting, open "My listings" and tap the red "Confirm room status" button at least every ${days} days (one tap confirms every room).`)}</p>
      <p><b>{t(
        `ถ้าไม่กดภายใน ${days} วัน ประกาศจะถูกปิดเป็นส่วนตัวอัตโนมัติ คนทั่วไปจะมองไม่เห็นและจองไม่ได้ เพราะระบบถือว่าห้องเต็มแล้ว`,
        `If you don't tap it within ${days} days, the listing becomes private automatically: nobody can see or book it, because the site treats the rooms as taken.`)}</b></p>
      <p className="note" style={{ margin: 0 }}>{t('ระบบแจ้งเตือนในกระดิ่ง 1 วันก่อนถูกปิด · กดยืนยันเมื่อไหร่ ประกาศกลับมาแสดงทันที', 'We remind you in the bell 1 day before · tap confirm any time and it shows again right away')}</p>
    </div>
  );
}
