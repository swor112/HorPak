import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import PostCard from '@/components/site/PostCard';
import Icon from '@/components/site/Icon';
import { AREAS, KINDS } from '@/lib/config';
import { POST_SELECT, type Post } from '@/lib/db';
import { getAmenities } from '@/lib/amenities-server';
import { DEFAULT_THEME } from '@/lib/theme';
import { getTheme } from '@/lib/theme-server';

export const dynamic = 'force-dynamic';

type SP = { area?: string; zone?: string; kind?: string; ac?: string; b?: string; max?: string; sort?: string; g?: string; am?: string | string[] };

/** ช่วงงบต่อเดือน (บาท) · ไม่มี max = ขึ้นไป */
const BUDGETS = [
  { k: '1000-2000', n: '1,000 – 2,000 บาท', min: 1000, max: 2000 },
  { k: '2000-3000', n: '2,000 – 3,000 บาท', min: 2000, max: 3000 },
  { k: '3000-4000', n: '3,000 – 4,000 บาท', min: 3000, max: 4000 },
  { k: '4000-', n: '4,000 บาทขึ้นไป', min: 4000, max: 0 },
] as const;
const SORTS = [['', 'ล่าสุด'], ['lo', 'ราคาต่ำ → สูง'], ['hi', 'ราคาสูง → ต่ำ']] as const;

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const f = await searchParams;
  const { sb, user } = await getMe();

  let q = sb.from('posts').select(POST_SELECT).eq('status', 'active').eq('admin_hidden', false);
  if (f.area === 'city' || f.area === 'mu') q = q.eq('area', f.area);
  if (f.zone) q = q.eq('zone', f.zone);
  if (f.kind === 'rent' || f.kind === 'resale') q = q.eq('kind', f.kind);
  if (f.g === 'female' || f.g === 'male') q = q.in('gender', [f.g, 'mixed']).neq('gender', f.g === 'female' ? 'male' : 'female');
  const am = (Array.isArray(f.am) ? f.am : f.am ? [f.am] : []).filter((a) => amen.all.some((x) => x.key === a));
  if (am.length) q = q.contains('amenities', am);
  const [{ data, error }, { data: locked }, theme, { data: favs }, amen] = await Promise.all([
    q, sb.rpc('locked_room_ids'), getTheme(),
    user ? sb.from('favorites').select('post_id').eq('user_id', user.id) : Promise.resolve({ data: [] as { post_id: number }[] }),
    getAmenities(sb),
  ]);
  const lockedSet = new Set<number>((locked as number[] | null) ?? []);
  const liked = new Set<number>((favs ?? []).map((x) => x.post_id));

  // กรองระดับห้อง: แอร์/พัดลม และงบ · โพสต์ต้องมีห้องที่ตรงเงื่อนไขอย่างน้อย 1 ห้อง
  const bud = BUDGETS.find((x) => x.k === f.b);
  const min = bud?.min ?? 0;
  const max = bud ? bud.max : Number(f.max) || 0; // f.max = ลิงก์แบบเก่า
  const posts = ((data ?? []) as unknown as Post[])
    .map((p) => ({
      p,
      rooms: p.rooms.filter((r) => r.status === 'available'
        && (f.ac !== 'air' || r.is_air) && (f.ac !== 'fan' || !r.is_air)
        && r.month_price >= min && (!max || r.month_price <= max)),
    }))
    .filter((x) => x.rooms.length > 0);
  const minPrice = (x: (typeof posts)[number]) => Math.min(...x.rooms.map((r) => r.month_price)); // งบ/เรียงราคา ใช้ค่าห้องต่อเดือน ตรงกับราคาบนการ์ด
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

  const filtered = !!(f.area || f.zone || (f.kind && f.kind !== 'all') || f.ac || f.b || f.max || f.g || am.length);
  const sortHref = (v: string) => {
    const sp = new URLSearchParams();
    Object.entries({ ...f, sort: v }).forEach(([key, x]) => (Array.isArray(x) ? x : [x]).forEach((y) => y && sp.append(key, y)));
    return `/?${sp}#results`;
  };
  const kindIcon = { all: 'home', rent: 'bed', resale: 'swap' } as const;

  return (
    <section className="home2">
      <div className="hx">
        <div className="hx-bg" aria-hidden="true" />
        <div className="wrap hx-in">
          <h1 className="hx-title">
            <span className="b1">หอชัวร์</span> <span className="b2">มหาสารคาม<svg className="swoosh" viewBox="0 0 300 18" aria-hidden="true"><path d="M3 13C80 4 190 2 297 8" /></svg></span>
            <svg className="spark" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 22 3 12M17 15l1-12M26 20l10-8" /></svg>
          </h1>
          <p className="hx-tag">&ldquo;{theme?.hero_title || DEFAULT_THEME.title}&rdquo;</p>
          {theme?.hero_sub && <p className="hx-sub">{theme.hero_sub}</p>}
          <ul className="hx-chips">
            <li><span className="ci"><Icon name="bolt" size={20} /></span><span>ค้นหาง่าย<br />รวดเร็ว</span></li>
            <li><span className="ci"><Icon name="shield" size={20} /></span><span>ข้อมูลเชื่อถือได้<br /><small>ผู้ลงประกาศยืนยันตัวตน</small></span></li>
            <li><span className="ci"><Icon name="heart" size={20} /></span><span>ตอบโจทย์<br />ทุกไลฟ์สไตล์</span></li>
          </ul>
        </div>
      </div>
      <div className="wrap">
        <form className="sx" action="/">
          <div className="sx-tabs" role="tablist" aria-label="ประเภทประกาศ">
            {Object.entries(KINDS).map(([k, n]) => {
              const on = (f.kind ?? 'all') === k;
              return <Link key={k} href={kindTab(k)} role="tab" aria-selected={on} className={on ? 'on' : undefined}><Icon name={kindIcon[k as keyof typeof kindIcon]} size={19} />{n}</Link>;
            })}
          </div>
          {f.kind && <input type="hidden" name="kind" value={f.kind} />}
          {f.area && <input type="hidden" name="area" value={f.area} />}
          {f.sort && <input type="hidden" name="sort" value={f.sort} />}
          <div className="sform sx-form">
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
              <select id="sMax" name="b" defaultValue={f.b ?? ''}><option value="">ไม่จำกัด</option>{BUDGETS.map((x) => <option key={x.k} value={x.k}>{x.n}</option>)}</select></div>
            <div><label htmlFor="sG">ประเภทหอ</label>
              <select id="sG" name="g" defaultValue={f.g ?? ''}><option value="">ทั้งหมด</option><option value="female">รับผู้หญิง</option><option value="male">รับผู้ชาย</option></select></div>
            <button className="btn sx-go"><Icon name="search" size={20} />ค้นหา</button>
          </div>
          <details className="amen-filter" open={am.length > 0}>
            <summary><Icon name="filter" size={17} />ต้องมีสิ่งอำนวยความสะดวก{am.length ? ` (เลือกไว้ ${am.length})` : ''}</summary>
            <div className="amen-pick">
              {amen.active.map((a) => (
                <label key={a.key} className={`chk amen ${am.includes(a.key) ? 'on' : ''}`}>
                  <input type="checkbox" name="am" value={a.key} defaultChecked={am.includes(a.key)} /> {a.label}
                </label>
              ))}
            </div>
          </details>
        </form>
      </div>
      <div className="wrap">
        <div className="rhead" id="results">
          <h2><span className="ri"><Icon name="megaphone" size={22} /></span>พบ <b>{posts.length}</b> ประกาศ{f.kind && f.kind !== 'all' ? <small> · {KINDS[f.kind as keyof typeof KINDS] ?? ''}</small> : null}</h2>
          {posts.length > 1 ? (
            <nav className="sortbar" aria-label="เรียงผลค้นหา">
              <span className="sb-l"><Icon name="filter" size={16} />เรียง</span>
              {SORTS.map(([v, n]) => {
                const on = (f.sort ?? '') === v || (!['lo', 'hi'].includes(f.sort ?? '') && v === '');
                return <Link key={v} href={sortHref(v)} scroll={false} className={on ? 'on' : undefined} aria-current={on ? 'true' : undefined}>{n}</Link>;
              })}
            </nav>
          ) : <svg className="skyline" viewBox="0 0 420 70" aria-hidden="true">
            <path d="M0 68h420M20 68V46h26v22M52 68V34h34v34M60 42h4M72 42h4M60 52h4M72 52h4M96 68V50h22v18M150 68V40l14-10 14 10v28M164 30V16M159 22h10M196 68V38h40v30M206 46h4M218 46h4M206 56h4M218 56h4M250 68V28h52v40M262 36h6M276 36h6M290 36h6M262 48h6M276 48h6M290 48h6M318 68V44h24v24" />
            <circle cx="372" cy="46" r="14" /><path d="M372 60v8M400 68V54" /><circle cx="400" cy="48" r="8" />
          </svg>}
        </div>
        {error && <div className="alert red">โหลดประกาศไม่สำเร็จ ลองรีเฟรชอีกครั้ง</div>}
        <div className="list">
          {posts.length === 0 && !error && (
            <div className="empty2">
              <svg className="ill" viewBox="0 0 320 150" aria-hidden="true">
                <g className="cl"><path d="M22 112a14 14 0 0 1 26-6 11 11 0 0 1 18 9H22z" /><path d="M244 60a12 12 0 0 1 22-5 9 9 0 0 1 15 8h-37z" /><path d="M250 118a16 16 0 0 1 30-7 12 12 0 0 1 20 10h-50z" /></g>
                <path className="gr" d="M10 126h300" />
                <g className="tr"><path d="M70 126v-22" /><ellipse cx="70" cy="94" rx="10" ry="16" /></g>
                <g className="hs"><path className="wall" d="M118 126V76l42-34 42 34v50z" /><path className="roof" d="M106 82l54-46 54 46" /><path className="chim" d="M186 38v18" />
                  <rect className="win" x="146" y="86" width="26" height="22" rx="2" /><path className="win-l" d="M159 86v22M146 97h26" /><rect className="door" x="128" y="98" width="14" height="28" rx="2" /></g>
                <g className="mag"><circle cx="214" cy="100" r="20" /><path d="m229 115 18 18" /></g>
              </svg>
              {filtered ? <>
                <h3>ไม่เจอห้องที่ตรงเงื่อนไข</h3>
                <p>ลองเปลี่ยนเงื่อนไขการค้นหา หรือขยายพื้นที่ดูนะ</p>
                <Link href="/" className="btn ghost"><Icon name="refresh" size={17} />ลองค้นหาใหม่</Link>
              </> : <>
                <h3>ยังไม่มีห้องว่างตอนนี้</h3>
                <p>เป็นเจ้าของหอหรือจะปล่อยต่อสัญญา? ลงประกาศได้ฟรี ไม่มีค่าบริการ</p>
                <Link href="/post/new" className="btn"><Icon name="plus" size={17} />ลงประกาศฟรี</Link>
              </>}
            </div>
          )}
          {posts.map(({ p, rooms }) => (
            <PostCard key={p.id} p={p} rooms={rooms} lockedSet={lockedSet} liked={liked.has(p.id)} uid={user?.id ?? null} amenityLabels={amen.labels} />
          ))}
        </div>
      </div>
    </section>
  );
}
