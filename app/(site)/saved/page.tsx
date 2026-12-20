import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { POST_SELECT, type Post } from '@/lib/db';
import PostCard from '@/components/site/PostCard';
import { getAmenities } from '@/lib/amenities-server';
import { getT } from '@/lib/i18n-server';
import { getUserRatings, type Rating } from '@/lib/public-cache';

export const dynamic = 'force-dynamic';

/** ที่ถูกใจ: ประกาศที่ผู้ใช้กดหัวใจเก็บไว้ เรียงจากที่กดล่าสุด */
export default async function SavedPage() {
  const [{ sb, user }, { lang, t }] = await Promise.all([getMe(), getT()]);
  if (!user) redirect('/login?next=/saved');
  const [{ data }, { data: locked }, amen, ratings] = await Promise.all([
    sb.from('favorites').select(`created_at,posts(${POST_SELECT})`).eq('user_id', user.id).order('created_at', { ascending: false }),
    sb.rpc('locked_room_ids'),
    getAmenities(),
    getUserRatings().catch(() => ({}) as Record<string, Rating>),
  ]);
  const lockedSet = new Set<number>((locked as number[] | null) ?? []);
  // ประกาศที่ถูกลบหรือปิดจนอ่านไม่ได้แล้ว ไม่แสดง
  const posts = ((data ?? []) as unknown as { posts: Post | null }[]).map((x) => x.posts).filter((p): p is Post => !!p);

  return (
    <div className="wrap" style={{ paddingTop: 16 }}>
      <div className="crumb"><Link href="/">{t('หน้าแรก', 'Home')}</Link> › {t('ที่ถูกใจ', 'Saved')}</div>
      <h1>{t('ที่ถูกใจ', 'Saved')} ({posts.length})</h1>
      <p className="note" style={{ margin: '0 0 14px' }}>{t('หอที่คุณกดหัวใจเก็บไว้ กดหัวใจอีกครั้งเพื่อเอาออก', 'Dorms you saved with the heart. Tap the heart again to remove.')}</p>
      <div className="list">
        {posts.length === 0 && <div className="empty">{t('ยังไม่ได้ถูกใจหอไหน กดรูปหัวใจที่ประกาศเพื่อเก็บไว้ดูทีหลัง', 'Nothing saved yet. Tap the heart on a listing to keep it for later.')} · <Link href="/">{t('ไปดูห้อง', 'Browse rooms')}</Link></div>}
        {posts.map((p) => {
          const closed = p.status !== 'active' || p.admin_hidden;
          const free = p.rooms.filter((r) => r.status === 'available');
          const note = closed ? <span className="pill red">{t('ปิดประกาศแล้ว', 'Listing closed')}</span>
            : free.length === 0 ? <span className="pill red">{p.rooms.some((r) => r.status === 'reserved') ? t('ติดจองหมดแล้ว', 'All reserved') : t('เต็มแล้ว', 'Full')}</span> : null;
          return <PostCard key={p.id} p={p} rooms={closed || free.length === 0 ? p.rooms : free} lockedSet={lockedSet} liked uid={user.id} amenityLabels={amen.labels} note={note} lang={lang} rating={ratings[p.owner_id]} />;
        })}
      </div>
    </div>
  );
}
