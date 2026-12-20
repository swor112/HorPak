import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import PostCard from '@/components/site/PostCard';
import UserReviews from '@/components/site/review/UserReviews';
import { getAmenities } from '@/lib/amenities-server';
import { getT } from '@/lib/i18n-server';
import {
  REVIEW_COLS, getActivePosts, getLockedRoomIds, getPublicProfile, getUserRatings, getUserReviews,
  type PublicReview, type Rating,
} from '@/lib/public-cache';
import type { Post } from '@/lib/db';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { t }] = await Promise.all([params, getT()]);
  const pf = UUID.test(id) ? await getPublicProfile(id).catch(() => null) : null;
  const nm = pf?.name?.trim() || t('ผู้ลงประกาศ', 'Poster');
  return { title: pf ? t(`${nm} · รีวิวผู้ลงประกาศ · หอชัวร์`, `${nm} · Poster reviews · HorSure`) : t('ไม่พบผู้ลงประกาศ · หอชัวร์', 'Poster not found · HorSure') };
}

/**
 * โปรไฟล์ผู้ลงประกาศ (เจ้าของหอ เจ้าของบ้าน ผู้ขายต่อสัญญา): คะแนนรีวิวรวม รีวิวทั้งหมด และประกาศที่เปิดอยู่
 * รีวิวติดตัวบุคคล ประกาศปิดไปแล้วรีวิวก็ยังอยู่ · ผู้หาห้องที่ไม่เคยลงประกาศไม่มีหน้านี้ (public_profile คืน null)
 */
export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [{ sb, user, profile, aal }, { lang, t }] = await Promise.all([getMe(), getT()]);
  const [pf, reviews, posts, locked, ratings, amen] = await Promise.all([
    getPublicProfile(id).catch(() => null),
    getUserReviews(id).catch(() => [] as PublicReview[]),
    getActivePosts().catch(() => [] as Post[]),
    getLockedRoomIds().catch(() => [] as number[]),
    getUserRatings().catch(() => ({}) as Record<string, Rating>),
    getAmenities(),
  ]);
  if (!pf) notFound();

  const isSubject = user?.id === id;
  const isAdmin = profile?.role === 'admin' && aal === 'aal2' && !profile.banned_at;
  const [{ data: myRv }, { data: canRv }, { data: favs }] = await Promise.all([
    user && !isSubject ? sb.from('reviews').select(REVIEW_COLS).eq('subject_id', id).eq('author_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    user && !isSubject ? sb.rpc('can_review_user', { p_subject: id }) : Promise.resolve({ data: false }),
    user ? sb.from('favorites').select('post_id').eq('user_id', user.id) : Promise.resolve({ data: [] as { post_id: number }[] }),
  ]);
  const lockedSet = new Set<number>(locked);
  const liked = new Set<number>(((favs ?? []) as { post_id: number }[]).map((x) => x.post_id));
  const mine = posts.filter((p) => p.owner_id === id);
  const since = new Date(pf.since).toLocaleDateString(lang === 'en' ? 'en-GB' : 'th-TH', { month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
  const avg = reviews.length ? (reviews.reduce((a, r) => a + r.stars, 0) / reviews.length).toFixed(1) : null;

  return (
    <div className="wrap" style={{ paddingTop: 16 }}>
      <div className="crumb"><Link href="/">{t('หน้าแรก', 'Home')}</Link> › {t('ผู้ลงประกาศ', 'Poster')}</div>
      {isSubject && <div className="alert ok owner-bar"><span><b>{t('นี่คือหน้าโปรไฟล์ของคุณ', 'This is your profile')}</b> {t('ผู้หาห้องเห็นหน้านี้เมื่อกดชื่อคุณในประกาศ', 'Renters see this page when they tap your name on a listing')}</span><span className="ob-act"><Link className="btn sec" href="/seller">{t('ประกาศของฉัน', 'My listings')}</Link></span></div>}
      <div className="box">
        <h1 style={{ marginBottom: 4 }}>{pf.name?.trim() || t('ผู้ลงประกาศ', 'Poster')}</h1>
        <div className="note" style={{ margin: '0 0 8px' }}>
          {avg ? <><span className="stars">★</span> <b style={{ color: 'var(--ink)' }}>{avg}</b> · {reviews.length} {t('รีวิว', 'reviews')}</> : t('ยังไม่มีรีวิว', 'No reviews yet')}
          {' · '}{t(`เป็นสมาชิกตั้งแต่ ${since}`, `Member since ${since}`)}
          {' · '}{t(`ประกาศที่เปิดอยู่ ${pf.active_posts} ประกาศ`, `${pf.active_posts} open listing${pf.active_posts === 1 ? '' : 's'}`)}
        </div>
        <div className="badges" style={{ padding: 0 }}>
          {pf.verified && <span className="vb">{t('ยืนยันตัวตนกับทีมงานแล้ว', 'ID-verified by our team')}</span>}
        </div>
      </div>

      <UserReviews lang={lang} subjectId={id} name={pf.name} reviews={reviews} mine={(myRv as PublicReview | null) ?? null} loggedIn={!!user}
        isSubject={isSubject} isAdmin={isAdmin} customer={canRv === true} next={`/u/${id}`} />

      <h2 style={{ margin: '18px 0 10px' }}>{t('ประกาศที่เปิดอยู่', 'Open listings')} ({mine.length})</h2>
      <div className="list">
        {mine.length === 0 && <div className="empty">{t('ตอนนี้ยังไม่มีประกาศที่เปิดอยู่', 'No open listings right now')}</div>}
        {mine.map((p) => {
          const free = p.rooms.filter((r) => r.status === 'available');
          return <PostCard key={p.id} p={p} rooms={free.length ? free : p.rooms} lockedSet={lockedSet} liked={liked.has(p.id)} uid={user?.id ?? null}
            amenityLabels={amen.labels} lang={lang} rating={ratings[p.owner_id]} />;
        })}
      </div>
    </div>
  );
}
