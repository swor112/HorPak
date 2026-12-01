import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import PostCard from '@/components/site/PostCard';
import { AREAS, KINDS } from '@/lib/config';
import { POST_SELECT, baht, roomPrice, type Post } from '@/lib/db';
import { AMENITIES } from '@/lib/amenities';
import { DEFAULT_THEME } from '@/lib/theme';
import { getTheme } from '@/lib/theme-server';

export const dynamic = 'force-dynamic';

type SP = { area?: string; zone?: string; kind?: string; ac?: string; max?: string; sort?: string; g?: string; am?: string | string[] };

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const f = await searchParams;
  const { sb, user } = await getMe();

  let q = sb.from('posts').select(POST_SELECT).eq('status', 'active').eq('admin_hidden', false);
  if (f.area === 'city' || f.area === 'mu') q = q.eq('area', f.area);
  if (f.zone) q = q.eq('zone', f.zone);
  if (f.kind === 'rent' || f.kind === 'resale') q = q.eq('kind', f.kind);
  if (f.g === 'female' || f.g === 'male') q = q.in('gender', [f.g, 'mixed']).neq('gender', f.g === 'female' ? 'male' : 'female');
  const am = (Array.isArray(f.am) ? f.am : f.am ? [f.am] : []).filter((a) => AMENITIES.some((x) => x.key === a));
  if (am.length) q = q.contains('amenities', am);
  const [{ data, error }, { data: locked }, theme, { data: favs }] = await Promise.all([
    q, sb.rpc('locked_room_ids'), getTheme(),
    user ? sb.from('favorites').select('post_id').eq('user_id', user.id) : Promise.resolve({ data: [] as { post_id: number }[] }),
  ]);
  const lockedSet = new Set<number>((locked as number[] | null) ?? []);
  const liked = new Set<number>((favs ?? []).map((x) => x.post_id));

  // กรองระดับห้อง: แอร์/พัดลม และงบ · โพสต์ต้องมีห้องที่ตรงเงื่อนไขอย่างน้อย 1 ห้อง
  const max = Number(f.max) || 0;
  const posts = ((data ?? []) as unknown as Post[])
    .map((p) => ({
      p,
      rooms: p.rooms.filter((r) => r.status === 'available'
        && (f.ac !== 'air' || r.is_air) && (f.ac !== 'fan' || !r.is_air)
        && (!max || roomPrice(p, r) <= max)),
    }))
    .filter((x) => x.rooms.length > 0);
  const minPrice = (x: (typeof posts)[number]) => Math.min(...x.rooms.map((r) => roomPrice(x.p, r)));
  if (f.sort === 'lo') posts.sort((a, b) => minPrice(a) - minPrice(b));
  else if (f.sort === 'hi') posts.sort((a, b) => minPrice(b) - minPrice(a));
  else if (f.sort === 'rev') posts.sort((a, b) => (b.p.reviews?.length ?? 0) - (a.p.reviews?.length ?? 0));
  else posts.sort((a, b) => +new Date(b.p.created_at) - +new Date(a.p.created_at));

  const kindTab = (k: string) => {
    const sp = new URLSearchParams();
    Object.entries({ ...f, kind: k }).forEach(([key, v]) => (Array.isArray(v) ? v : [v]).forEach((x) => x && sp.append(key, x)));
    if (k === 'all') sp.delete('kind');
    return `/?${sp}`;
  };

  return (
    <section>
      <div className="hero">
        <div className="bg" aria-hidden="true"></div>
        <div className="wrap">
          <h1>{theme?.hero_title || DEFAULT_THEME.title}</h1>
          <p className="sub">{theme?.hero_sub || DEFAULT_THEME.sub}</p>
          <div style={{ height: 'clamp(120px,16vw,170px)' }}></div>
        </div>
      </div>
      <div className="wrap">
        <form className="search" action="/">
          <div className="tabs">
            {Object.entries(KINDS).map(([k, n]) => (
              <Link key={k} href={kindTab(k)} className={(f.kind ?? 'all') === k ? 'on' : undefined}>{n}</Link>
            ))}
          </div>
          {f.kind && <input type="hidden" name="kind" value={f.kind} />}
          <div className="sform">
            <div><label htmlFor="sArea">เขต</label>
              <select id="sArea" name="area" defaultValue={f.area ?? ''}>
                <option value="">ทั้งจังหวัด</option>
                {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{a.n}</option>)}
              </select></div>
            <div><label htmlFor="sZone">โซน</label>
              <select id="sZone" name="zone" defaultValue={f.zone ?? ''}>
                <option value="">ทุกโซน</option>
                {Object.entries(AREAS).map(([k, a]) => (
                  <optgroup key={k} label={a.n}>{a.z.map((z) => <option key={z} value={z}>{z}</option>)}</optgroup>
                ))}
              </select></div>
            <div><label htmlFor="sAc">ประเภทห้อง</label>
              <select id="sAc" name="ac" defaultValue={f.ac ?? ''}><option value="">ทั้งหมด</option><option value="air">ห้องแอร์</option><option value="fan">ห้องพัดลม</option></select></div>
            <div><label htmlFor="sMax">งบต่อเดือน</label>
              <select id="sMax" name="max" defaultValue={f.max ?? ''}><option value="">ไม่จำกัด</option>{[2000, 2500, 3000, 3500, 4000].map((v) => <option key={v} value={v}>{baht(v)}</option>)}</select></div>
            <div><label htmlFor="sG">ประเภทหอ</label>
              <select id="sG" name="g" defaultValue={f.g ?? ''}><option value="">ทั้งหมด</option><option value="female">รับผู้หญิง</option><option value="male">รับผู้ชาย</option></select></div>
            <button className="btn">ค้นหา</button>
          </div>
          <details className="amen-filter" open={am.length > 0}>
            <summary>ต้องมีสิ่งอำนวยความสะดวก{am.length ? ` (เลือกไว้ ${am.length})` : ''}</summary>
            <div className="amen-pick">
              {AMENITIES.map((a) => (
                <label key={a.key} className={`chk amen ${am.includes(a.key) ? 'on' : ''}`}>
                  <input type="checkbox" name="am" value={a.key} defaultChecked={am.includes(a.key)} /> {a.label}
                </label>
              ))}
            </div>
          </details>
        </form>
      </div>
      <div className="wrap">
        <div className="bar"><div>พบ <b>{posts.length}</b> ประกาศ{f.kind && f.kind !== 'all' ? ` · ${KINDS[f.kind as keyof typeof KINDS] ?? ''}` : ''}</div></div>
        {error && <div className="alert red">โหลดประกาศไม่สำเร็จ ลองรีเฟรชอีกครั้ง</div>}
        <div className="list">
          {posts.length === 0 && !error && <div className="empty">ไม่เจอห้องที่ตรงเงื่อนไข ลองเปลี่ยนโซนหรือขยับงบขึ้นหน่อย · <Link href="/">ล้างตัวกรอง</Link></div>}
          {posts.map(({ p, rooms }) => (
            <PostCard key={p.id} p={p} rooms={rooms} lockedSet={lockedSet} liked={liked.has(p.id)} uid={user?.id ?? null} />
          ))}
        </div>
      </div>
    </section>
  );
}
