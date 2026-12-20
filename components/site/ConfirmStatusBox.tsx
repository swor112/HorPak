import RpcButton from '@/components/site/RpcButton';
import { confirmState } from '@/lib/confirm';
import { fmtTimeL, tr, type Lang } from '@/lib/i18n';

type P = { id: number; dorm_name: string; status_confirmed_at?: string | null };

/**
 * กล่องแดงบนสุดของหน้า "ประกาศของฉัน": ปุ่มแดงปุ่มเดียว ยืนยันทุกประกาศ ไม่ต้องแก้ทีละห้อง
 * ไม่กดภายใน N วัน → ประกาศถูกปิดเป็นส่วนตัว คนทั่วไปมองไม่เห็น
 */
export default function ConfirmStatusBox({ posts, days, lang }: { posts: P[]; days: number; lang: Lang }) {
  const t = tr(lang);
  if (posts.length === 0) return null;
  const st = posts.map((p) => ({ p, s: confirmState(p.status_confirmed_at, days) }));
  const expired = st.filter((x) => x.s.expired);
  const next = st.filter((x) => !x.s.expired).sort((a, b) => a.s.dueAt.getTime() - b.s.dueAt.getTime())[0];
  return (
    <div className="confirm-box" id="confirm">
      <h2>{t('ยืนยันสถานะห้อง', 'Confirm room status')}</h2>
      <p><b>{t(`ต้องกดปุ่มแดงทุก ${days} วัน`, `Tap the red button every ${days} days`)}</b> {t(
        `ถ้าไม่กด ประกาศจะถูกปิดเป็นส่วนตัว คนทั่วไปจะมองไม่เห็น เพราะระบบถือว่าห้องเต็มแล้ว`,
        `If you don't, your listings become private and nobody can see them, because the site treats the rooms as taken.`)}</p>
      {expired.length > 0
        ? <div className="alert red" style={{ textAlign: 'left' }}><b>{t(`${expired.length} ประกาศถูกปิดเป็นส่วนตัวแล้ว`, `${expired.length} listing(s) are now private`)}</b>: {expired.map((x) => x.p.dorm_name).join(', ')} · {t('กดปุ่มแดงด้านล่าง ประกาศจะกลับมาแสดงทันที', 'tap the red button below to show them again right away')}</div>
        : next && <p className={next.s.soon ? undefined : 'ok-t'}>{next.s.soon
            ? <b style={{ color: 'var(--red, #d32f2f)' }}>{t(`เหลืออีก ${next.s.daysLeft} วัน ประกาศจะถูกปิด (${fmtTimeL(lang, next.s.dueAt.toISOString())})`, `${next.s.daysLeft} day(s) left before your listings go private (${fmtTimeL(lang, next.s.dueAt.toISOString())})`)}</b>
            : t(`ประกาศแสดงอยู่ · กดครั้งต่อไปภายใน ${fmtTimeL(lang, next.s.dueAt.toISOString())} (อีก ${next.s.daysLeft} วัน)`, `Listings are live · next confirm by ${fmtTimeL(lang, next.s.dueAt.toISOString())} (${next.s.daysLeft} days)`)}</p>}
      <RpcButton fn="confirm_post_status" args={{ p_post_id: null }} className="btn red big"
        label={t('✔ ยืนยันสถานะห้อง (ห้องยังเป็นตามที่ตั้งไว้)', '✔ Confirm room status (rooms are as listed)')} />
      <p className="note">{t('กดครั้งเดียวยืนยันทุกประกาศ · ถ้าห้องเต็มหรือว่างเปลี่ยนไป ให้เปลี่ยนสถานะห้องด้านล่างก่อนกด', 'One tap confirms all listings · if a room changed, update its status below first')}</p>
    </div>
  );
}
