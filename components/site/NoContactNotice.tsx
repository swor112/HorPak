import Link from 'next/link';
import { CLAIM_DAYS } from '@/lib/no-contact';
import { tr, type Lang } from '@/lib/i18n';

/** แจ้งผู้ลงประกาศ (หอ บ้านเช่า ขายต่อสัญญา): ติดต่อผู้จองไม่ได้จนครบเวลาติดจอง ขอรับค่าจองเป็นค่าเสียเวลาได้ · ไม่ใช้กับพาร์ทเนอร์บริการเสริม */
export default function NoContactNotice({ holdH = 72, lang }: { holdH?: number; lang: Lang }) {
  const t = tr(lang);
  return (
    <div className="box" role="note">
      <h2>{t('ลูกค้าจองแล้วติดต่อไม่ได้ เรามีค่าเสียเวลาให้', "Booker won't respond? We compensate your time")}</h2>
      <p>{t(
        `ถ้าลูกค้าจองแล้วคุณติดต่อไม่ได้เลยภายใน ${holdH} ชั่วโมงหลังจอง HorSure ยินดีมอบค่าจองที่ลูกค้าคนนั้นชำระไว้ให้คุณเต็มจำนวน เป็นค่าเสียเวลาที่กันห้องไว้`,
        `If you can't reach a booker at all within ${holdH} hours of the booking, HorSure will give you the full booking fee they paid, for the time you held the room.`)}</p>
      <ul>
        <li>{t('โทรและทัก LINE หาลูกค้า แล้วแคปหน้าจอไว้เป็นหลักฐาน', 'Call and message the booker on LINE, and keep screenshots as proof')}</li>
        <li>{t(`ครบ ${holdH} ชม. แล้วแจ้งทีมงานภายใน ${CLAIM_DAYS} วัน ที่เมนู "ประกาศของฉัน"`, `After ${holdH} h, tell us within ${CLAIM_DAYS} days from "My listings"`)}</li>
        <li>{t('ระหว่างนั้นอย่ากดยกเลิกการจอง เพราะระบบจะคืนเงินให้ลูกค้าแทน', "Don't cancel the booking meanwhile, or the fee is refunded to the booker instead")}</li>
      </ul>
      <p className="note" style={{ margin: 0 }}>{t('ถ้าลูกค้าขอคืนเงินภายในเวลาดังกล่าว เงินจะคืนให้ลูกค้า · ทีมงานตรวจสอบก่อนโอนทุกครั้ง', 'If the booker requests a refund in time, the fee goes back to them · we check every case before paying')} · <Link href="/terms" target="_blank">{t('อ่านเงื่อนไข ข้อ 5', 'Read the terms, section 5')}</Link></p>
    </div>
  );
}
