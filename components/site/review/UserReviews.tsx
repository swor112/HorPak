import Link from 'next/link';
import ReviewForm from './ReviewForm';
import ReviewReply from './ReviewReply';
import ReportReview from './ReportReview';
import { fmtTimeL, type Lang } from '@/lib/i18n';
import type { PublicReview } from '@/lib/public-cache';

type Props = {
  lang: Lang;
  subjectId: string;
  /** ชื่อผู้ลงประกาศที่แสดงในหัวข้อ */
  name: string;
  reviews: PublicReview[];
  /** รีวิวของผู้ชมเอง (ถ้ามี) แสดงแยกบนสุดพร้อมปุ่มแก้ */
  mine: PublicReview | null;
  loggedIn: boolean;
  /** ผู้ชมคือคนที่ถูกรีวิว (ตอบรีวิวได้ เขียนรีวิวตัวเองไม่ได้) */
  isSubject: boolean;
  isAdmin: boolean;
  /** ผู้ชมเคยจองและชำระค่าจองกับคนนี้ (ฐานข้อมูลตรวจซ้ำตอนส่ง) */
  customer: boolean;
  /** หน้าที่กลับมาหลังเข้าสู่ระบบ */
  next: string;
  /** แสดงแค่ N รีวิวล่าสุด แล้วมีลิงก์ไปหน้าโปรไฟล์ (ใช้ในหน้าประกาศ) */
  limit?: number;
};

/**
 * รีวิวผู้ลงประกาศ: คะแนนเฉลี่ย + แท่งแยกดาว + ฟอร์มรีวิว + รายการรีวิวพร้อมคำตอบ
 * รีวิวติดตัวบุคคล (เหมือนรีวิวไรเดอร์) จึงเห็นได้แม้ประกาศที่จองไว้ปิดไปแล้ว
 */
export default function UserReviews({ lang, subjectId, name, reviews, mine, loggedIn, isSubject, isAdmin, customer, next, limit }: Props) {
  const t = (th: string, en: string) => (lang === 'en' ? en : th);
  const n = reviews.length;
  const avg = n ? reviews.reduce((a, r) => a + r.stars, 0) / n : 0;
  const round = Math.round(avg);
  const dist = [5, 4, 3, 2, 1].map((s) => ({ s, c: reviews.filter((r) => r.stars === s).length }));
  const others = reviews.filter((r) => r.id !== mine?.id);
  const shown = limit ? others.slice(0, limit) : others;
  const unanswered = reviews.filter((r) => !r.owner_reply).length;
  const profile = `/u/${subjectId}`;

  return (
    <div className="box" id="reviews">
      <h2>{t(`รีวิว${name}`, `Reviews of ${name}`)}</h2>
      <p className="note" style={{ marginTop: -6 }}>{t('รีวิวจากลูกค้าที่เคยจองกับผู้ลงประกาศคนนี้ผ่านเว็บ รวมทุกประกาศของเขา', 'From customers who booked with this poster through the site, across all their listings')}</p>
      {n ? (
        <div className="revsum">
          <div className="big"><b>{avg.toFixed(1)}</b><span className="stars">{'★'.repeat(round)}<span className="dim">{'★'.repeat(5 - round)}</span></span><span className="note" style={{ margin: 0 }}>{n} {t('รีวิว', 'reviews')}</span></div>
          <div className="bars5">{dist.map((d) => (
            <div key={d.s}><span>{d.s} ★</span><i><em style={{ width: `${(d.c / n) * 100}%` }} /></i><span>{d.c}</span></div>
          ))}</div>
        </div>
      ) : <p className="note">{t('ยังไม่มีรีวิว ลูกค้าที่จองผ่านเว็บจะรีวิวได้', 'No reviews yet. Customers who book through the site can leave one.')}</p>}

      <ReviewForm subjectId={subjectId} next={next} loggedIn={loggedIn} isOwner={isSubject} customer={customer}
        mine={mine ? { stars: mine.stars, body: mine.body, hidden: mine.hidden } : null} />
      {mine && <div id={`rv${mine.id}`}><ReviewReply reviewId={mine.id} reply={mine.owner_reply} replyAt={mine.owner_reply_at} isOwner={false} /></div>}
      {isSubject && unanswered > 0 && <p className="note">{t(`ยังไม่ได้ตอบ ${unanswered} รีวิว · การตอบรีวิวช่วยให้ผู้หาห้องมั่นใจมากขึ้น`, `${unanswered} reviews without a reply · replying builds trust with renters`)}</p>}

      <div className="revlist">
        {shown.map((r) => (
          <div className="rev" key={r.id} id={`rv${r.id}`}>
            <div className="rh"><span className="stars">{'★'.repeat(r.stars)}<span className="dim">{'★'.repeat(5 - r.stars)}</span></span>
              <span className="vb">{r.author_label}</span><span className="note" style={{ margin: 0 }}>{fmtTimeL(lang, r.created_at)}{r.updated_at && t(' · แก้ไขแล้ว', ' · edited')}</span></div>
            {r.post_label && <div className="note" style={{ margin: '2px 0 0' }}>{t('จองที่', 'Booked at')} {r.post_label}</div>}
            <p>{r.body}</p>
            <ReviewReply reviewId={r.id} reply={r.owner_reply} replyAt={r.owner_reply_at} isOwner={isSubject} />
            {/* รีวิวของตัวเองถูกกรองออกจากรายการนี้แล้ว · แอดมินซ่อนได้เองในหน้าแอดมิน */}
            {!isAdmin && <ReportReview reviewId={r.id} next={next} loggedIn={loggedIn} />}
          </div>
        ))}
      </div>
      {limit && others.length > limit && <p><Link href={`${profile}#reviews`}>{t(`ดูรีวิวทั้งหมด ${n} รีวิว`, `See all ${n} reviews`)}</Link></p>}
    </div>
  );
}
