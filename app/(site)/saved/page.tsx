import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { POST_SELECT, type Post } from '@/lib/db';
import PostCard from '@/components/site/PostCard';
import { getAmenities } from '@/lib/amenities-server';

export const dynamic = 'force-dynamic';

/** ที่ถูกใจ: ประกาศที่ผู้ใช้กดหัวใจเก็บไว้ เรียงจากที่กดล่าสุด */
export default async function SavedPage() {
  const { sb, user } = await getMe();
  if (!user) redirect('/login?next=/saved');
  const [{ data }, { data: locked }, amen] = await Promise.all([
    sb.from('favorites').select(`created_at,posts(${POST_SELECT})`).eq('user_id', user.id).order('created_at', { ascending: false }),
    sb.rpc('locked_room_ids'),
    getAmenities(sb),
  ]);
  const lockedSet = new Set<number>((locked as number[] | null) ?? []);
  // ประกาศที่ถูกลบหรือปิดจนอ่านไม่ได้แล้ว ไม่แสดง
  const posts = ((data ?? []) as unknown as { posts: Post | null }[]).map((x) => x.posts).filter((p): p is Post => !!p);

  return (
    <div className="wrap" style={{ paddingTop: 16 }}>
      <div className="crumb"><Link href="/">หน้าแรก</Link> › ที่ถูกใจ</div>
      <h1>ที่ถูกใจ ({posts.length})</h1>
      <p className="note" style={{ margin: '0 0 14px' }}>หอที่คุณกดหัวใจเก็บไว้ กดหัวใจอีกครั้งเพื่อเอาออก</p>
      <div className="list">
        {posts.length === 0 && <div className="empty">ยังไม่ได้ถูกใจหอไหน กดรูปหัวใจที่ประกาศเพื่อเก็บไว้ดูทีหลัง · <Link href="/">ไปดูห้อง</Link></div>}
        {posts.map((p) => {
          const closed = p.status !== 'active' || p.admin_hidden;
          const free = p.rooms.filter((r) => r.status === 'available');
          const note = closed ? <span className="pill red">ปิดประกาศแล้ว</span>
            : free.length === 0 ? <span className="pill red">{p.rooms.some((r) => r.status === 'reserved') ? 'ติดจองหมดแล้ว' : 'เต็มแล้ว'}</span> : null;
          return <PostCard key={p.id} p={p} rooms={closed || free.length === 0 ? p.rooms : free} lockedSet={lockedSet} liked uid={user.id} amenityLabels={amen.labels} note={note} />;
        })}
      </div>
    </div>
  );
}
