import RpcButton from '@/components/site/RpcButton';
import { confirmState } from '@/lib/confirm';
import { fmtTimeL, tr, type Lang } from '@/lib/i18n';

type P = { id: number; dorm_name: string; status_confirmed_at?: string | null; created_at?: string };

/**
 * กล่องบนสุดของหน้า "ประกาศของฉัน": ปุ่มเดียว ยืนยันทุกประกาศ ไม่ต้องแก้ทีละห้อง
 * แดง = ต้องกด (ยังไม่เคยกด / ใกล้ครบกำหนด / ถูกปิดแล้ว) · เขียว = กดยืนยันครบทุกประกาศแล้ว
 * ไม่กดภายใน N วัน → ประกาศถูกปิดเป็นส่วนตัว คนทั่วไปมองไม่เห็น
 */
export default function ConfirmStatusBox({ posts, days, lang }: { posts: P[]; days: number; lang: Lang }) {
  const t = tr(lang);
  if (posts.length === 0) return null;
  const st = posts.map((p) => ({ p, s: confirmState(p.status_confirmed_at, days) }));
  const expired = st.filter((x) => x.s.expired);
  const next = st.filter((x) => !x.s.expired).sort((a, b) => a.s.dueAt.getTime() - b.s.dueAt.getTime())[0];
  // ลงประกาศใหม่ ฐานข้อมูลตั้งเวลายืนยัน = เวลาลงประกาศ จึงนับว่ากดแล้วเมื่อเวลายืนยันใหม่กว่าเวลาลงประกาศ
  const pressed = (p: P) => !!p.status_confirmed_at && (!p.created_at || Date.parse(p.status_confirmed_at) > Date.parse(p.created_at));
  if (next && st.every((x) => pressed(x.p) && !x.s.expired && !x.s.soon)) return (
    <div className="confirm-box done" id="confirm">
      <h2>{t('✔ ยืนยันสถานะห้องแล้ว', '✔ Room status confirmed')}</h2>
      <p className="ok-t">{t(`ประกาศแสดงอยู่ · กดครั้งต่อไปภายใน ${fmtTimeL(lang, next.s.dueAt.toISOString())} (อีก ${next.s.daysLeft} วัน)`, `Listings are live · next confirm by ${fmtTimeL(lang, next.s.dueAt.toISOString())} (${next.s.daysLeft} days)`)}</p>
      <p>{t(`ต้องกดยืนยันทุก ${days} วัน ใกล้ครบกำหนดกรอบนี้จะกลับเป็นสีแดง ถ้าไม่กด ประกาศจะถูกปิดเป็นส่วนตัว`, `Confirm every ${days} days. This box turns red when it is almost due. If you don't confirm, your listings become private.`)}</p>
      <RpcButton fn="confirm_post_status" args={{ p_post_id: null }} className="btn sec big" label={t('ยืนยันอีกครั้ง', 'Confirm again')} />
      <p className="note">{t('ถ้าห้องเต็มหรือว่างเปลี่ยนไป ให้เปลี่ยนสถานะห้องด้านล่าง', 'If a room changed, update its status below')}</p>
    </div>
  );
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
