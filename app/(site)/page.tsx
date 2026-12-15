import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import PostCard from '@/components/site/PostCard';
import Icon from '@/components/site/Icon';
import { AREAS, KINDS } from '@/lib/config';
import type { Post } from '@/lib/db';
import { getAmenities } from '@/lib/amenities-server';
import { getActivePosts, getAmenitiesCached, getLockedRoomIds, type PostFilter } from '@/lib/public-data';
import { DEFAULT_THEME } from '@/lib/theme';
import { getTheme } from '@/lib/theme-server';
import { getT } from '@/lib/i18n-server';
import { KIND_L, amenEn, pick, place } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

type SP = { page?: string; area?: string; zone?: string; kind?: string; ac?: string; b?: string; max?: string; sort?: string; g?: string; am?: string | string[] };

/** ช่วงงบต่อเดือน (บาท) · ไม่มี max = ขึ้นไป */
const BUDGETS = [
  { k: '1000-2000', n: ['1,000 – 2,000 บาท', '฿1,000 – 2,000'], min: 1000, max: 2000 },
  { k: '2000-3000', n: ['2,000 – 3,000 บาท', '฿2,000 – 3,000'], min: 2000, max: 3000 },
  { k: '3000-4000', n: ['3,000 – 4,000 บาท', '฿3,000 – 4,000'], min: 3000, max: 4000 },
  { k: '4000-', n: ['4,000 บาทขึ้นไป', '฿4,000 and up'], min: 4000, max: 0 },
] as const;
/** การ์ดต่อหน้า · หน้ายาวเกินทำให้มือถือโหลดช้าและกินเน็ต */
const PER_PAGE = 24;
const SORTS = [['', ['ล่าสุด', 'Newest']], ['lo', ['ราคาต่ำ → สูง', 'Price low → high']], ['hi', ['ราคาสูง → ต่ำ', 'Price high → low']]] as const;

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const f = await searchParams;
  const [{ sb, user }, { lang, t }] = await Promise.all([getMe(), getT()]);

  // สิ่งอำนวยความสะดวกต้องโหลดก่อน เพราะใช้ตรวจค่าตัวกรอง am จาก URL
  const amen = await getAmenitiesCached().catch(() => getAmenities(sb));
  const am = (Array.isArray(f.am) ? f.am : f.am ? [f.am] : []).filter((a) => amen.all.some((x) => x.key === a)).sort();
  const filter: PostFilter = {
    area: f.area === 'city' || f.area === 'mu' ? f.area : undefined,
    // รับเฉพาะโซนที่มีจริง · ค่ามั่วจาก URL จะไม่สร้างแคชใหม่ไม่รู้จบ
    zone: f.zone && Object.values(AREAS).some((a) => (a.z as readonly string[]).includes(f.zone!)) ? f.zone : undefined,
    kind: f.kind === 'rent' || f.kind === 'resale' ? f.kind : undefined,
    g: f.g === 'female' || f.g === 'male' ? f.g : undefined,
    am: am.length ? am : undefined,
  };
  const [{ data, error }, locked, theme, { data: favs }] = await Promise.all([
    getActivePosts(filter).catch(() => ({ data: null, error: true })),
    getLockedRoomIds().catch(() => [] as number[]),
    getTheme(),
    user ? sb.from('favorites').select('post_id').eq('user_id', user.id) : Promise.resolve({ data: [] as { post_id: number }[] }),
  ]);
  const lockedSet = new Set<number>(locked);
  const liked = new Set<number>((favs ?? []).map((x) => x.post_id));

  // กรองระดับห้อง: แอร์/พัดลม และงบ · โพสต์ต้องมีห้องที่ตรงเงื่อนไขอย่างน้อย 1 ห้อง
  const bud = BUDGETS.find((x) => x.k === f.b);
  const min = bud?.min ?? 0;
  const max = bud ? bud.max : Number(f.max) || 0; // f.max = ลิงก์แบบเก่า
  const posts = ((data ?? []) as Post[])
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

  const pages = Math.max(1, Math.ceil(posts.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(f.page)) || 1));
  const shown = posts.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const pageHref = (n: number) => {
    const sp = new URLSearchParams();
    Object.entries({ ...f, page: n > 1 ? String(n) : '' }).forEach(([key, x]) => (Array.isArray(x) ? x : [x]).forEach((y) => y && sp.append(key, y)));
    return `/?${sp}#results`;
  };

  const kindTab = (k: string) => {
    const sp = new URLSearchParams();
    Object.entries({ ...f, kind: k, page: '' }).forEach(([key, v]) => (Array.isArray(v) ? v : [v]).forEach((x) => x && sp.append(key, x)));
    if (k === 'all') sp.delete('kind');
    return `/?${sp}`;
  };

  const filtered = !!(f.area || f.zone || (f.kind && f.kind !== 'all') || f.ac || f.b || f.max || f.g || am.length);
  const sortHref = (v: string) => {
    const sp = new URLSearchParams();
    Object.entries({ ...f, sort: v, page: '' }).forEach(([key, x]) => (Array.isArray(x) ? x : [x]).forEach((y) => y && sp.append(key, y)));
    return `/?${sp}#results`;
  };
  const kindIcon = { all: 'home', rent: 'bed', resale: 'swap' } as const;

  return (
    <section className="home2">
      <div className="hx">
        <div className="hx-bg" aria-hidden="true" />
        <div className="wrap hx-in">
          <h1 className="hx-title">
            <span className="b1">{t('หอชัวร์', 'HorSure')}</span> <span className="b2">{t('มหาสารคาม', 'Maha Sarakham')}<svg className="swoosh" viewBox="0 0 300 18" aria-hidden="true"><path d="M3 13C80 4 190 2 297 8" /></svg></span>
            <svg className="spark" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 22 3 12M17 15l1-12M26 20l10-8" /></svg>
          </h1>
          {/* ข้อความหัวเว็บแอดมินตั้งเป็นภาษาไทย · โหมดอังกฤษใช้ข้อความแปลคงที่ */}
          <p className="hx-tag">&ldquo;{lang === 'en' ? 'Easy dorm hunting near MSU and in Maha Sarakham town' : theme?.hero_title || DEFAULT_THEME.title}&rdquo;</p>
          {lang === 'th' && theme?.hero_sub && <p className="hx-sub">{theme.hero_sub}</p>}
          <ul className="hx-chips">
            <li><span className="ci"><Icon name="bolt" size={20} /></span><span>{t('ค้นหาง่าย', 'Quick &')}<br />{t('รวดเร็ว', 'easy search')}</span></li>
            <li><span className="ci"><Icon name="shield" size={20} /></span><span>{t('ข้อมูลเชื่อถือได้', 'Trusted listings')}<br /><small>{t('ผู้ลงประกาศยืนยันตัวตน', 'ID-verified posters')}</small></span></li>
            <li><span className="ci"><Icon name="heart" size={20} /></span><span>{t('ตอบโจทย์', 'Fits every')}<br />{t('ทุกไลฟ์สไตล์', 'lifestyle')}</span></li>
          </ul>
        </div>
      </div>
      <div className="wrap">
        <form className="sx" action="/">
          <div className="sx-tabs" role="tablist" aria-label={t('ประเภทประกาศ', 'Listing type')}>
            {Object.keys(KINDS).map((k) => {
              const on = (f.kind ?? 'all') === k;
              return <Link key={k} href={kindTab(k)} role="tab" aria-selected={on} className={on ? 'on' : undefined}><Icon name={kindIcon[k as keyof typeof kindIcon]} size={19} />{pick(lang, KIND_L[k as keyof typeof KIND_L])}</Link>;
            })}
          </div>
          {f.kind && <input type="hidden" name="kind" value={f.kind} />}
          {f.area && <input type="hidden" name="area" value={f.area} />}
          {f.sort && <input type="hidden" name="sort" value={f.sort} />}
          <div className="sform sx-form">
            <div><label htmlFor="sZone">{t('โซน', 'Zone')}</label>
              <select id="sZone" name="zone" defaultValue={f.zone ?? ''}>
                <option value="">{t('ทุกโซน', 'All zones')}</option>
                {Object.entries(AREAS).map(([k, a]) => (
                  <optgroup key={k} label={place(lang, a.n)}>{a.z.map((z) => <option key={z} value={z}>{place(lang, z)}</option>)}</optgroup>
                ))}
              </select></div>
            <div><label htmlFor="sAc">{t('ประเภทห้อง', 'Room type')}</label>
              <select id="sAc" name="ac" defaultValue={f.ac ?? ''}><option value="">{t('ทั้งหมด', 'All')}</option><option value="air">{t('ห้องแอร์', 'Air-con')}</option><option value="fan">{t('ห้องพัดลม', 'Fan')}</option></select></div>
            <div><label htmlFor="sMax">{t('งบต่อเดือน', 'Monthly budget')}</label>
              <select id="sMax" name="b" defaultValue={f.b ?? ''}><option value="">{t('ไม่จำกัด', 'Any')}</option>{BUDGETS.map((x) => <option key={x.k} value={x.k}>{pick(lang, x.n)}</option>)}</select></div>
            <div><label htmlFor="sG">{t('ประเภทหอ', 'Dorm type')}</label>
              <select id="sG" name="g" defaultValue={f.g ?? ''}><option value="">{t('ทั้งหมด', 'All')}</option><option value="female">{t('รับผู้หญิง', 'Women')}</option><option value="male">{t('รับผู้ชาย', 'Men')}</option></select></div>
            <button className="btn sx-go"><Icon name="search" size={20} />{t('ค้นหา', 'Search')}</button>
          </div>
          <details className="amen-filter" open={am.length > 0}>
            <summary><Icon name="filter" size={17} />{t('ต้องมีสิ่งอำนวยความสะดวก', 'Must have amenities')}{am.length ? t(` (เลือกไว้ ${am.length})`, ` (${am.length} selected)`) : ''}</summary>
            <div className="amen-pick">
              {amen.active.map((a) => (
                <label key={a.key} className={`chk amen ${am.includes(a.key) ? 'on' : ''}`}>
                  <input type="checkbox" name="am" value={a.key} defaultChecked={am.includes(a.key)} /> {amenEn(lang, a.key, a.label)}
                </label>
              ))}
            </div>
          </details>
        </form>
      </div>
      <div className="wrap">
        <div className="rhead" id="results">
          <h2><span className="ri"><Icon name="megaphone" size={22} /></span>{t('พบ', 'Found')} <b>{posts.length}</b> {t('ประกาศ', posts.length === 1 ? 'listing' : 'listings')}{f.kind === 'rent' || f.kind === 'resale' ? <small> · {pick(lang, KIND_L[f.kind])}</small> : null}</h2>
          {posts.length > 1 ? (
            <nav className="sortbar" aria-label={t('เรียงผลค้นหา', 'Sort results')}>
              <span className="sb-l"><Icon name="filter" size={16} />{t('เรียง', 'Sort')}</span>
              {SORTS.map(([v, n]) => {
                const on = (f.sort ?? '') === v || (!['lo', 'hi'].includes(f.sort ?? '') && v === '');
                return <Link key={v} href={sortHref(v)} scroll={false} className={on ? 'on' : undefined} aria-current={on ? 'true' : undefined}>{pick(lang, n)}</Link>;
              })}
            </nav>
          ) : <svg className="skyline" viewBox="0 0 420 70" aria-hidden="true">
            <path d="M0 68h420M20 68V46h26v22M52 68V34h34v34M60 42h4M72 42h4M60 52h4M72 52h4M96 68V50h22v18M150 68V40l14-10 14 10v28M164 30V16M159 22h10M196 68V38h40v30M206 46h4M218 46h4M206 56h4M218 56h4M250 68V28h52v40M262 36h6M276 36h6M290 36h6M262 48h6M276 48h6M290 48h6M318 68V44h24v24" />
            <circle cx="372" cy="46" r="14" /><path d="M372 60v8M400 68V54" /><circle cx="400" cy="48" r="8" />
          </svg>}
        </div>
        {error && <div className="alert red">{t('โหลดประกาศไม่สำเร็จ ลองรีเฟรชอีกครั้ง', 'Could not load listings. Please refresh.')}</div>}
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
                <h3>{t('ไม่เจอห้องที่ตรงเงื่อนไข', 'No rooms match your search')}</h3>
                <p>{t('ลองเปลี่ยนเงื่อนไขการค้นหา หรือขยายพื้นที่ดูนะ', 'Try changing your filters or widening the area.')}</p>
                <Link href="/" className="btn ghost"><Icon name="refresh" size={17} />{t('ลองค้นหาใหม่', 'Start over')}</Link>
              </> : <>
                <h3>{t('ยังไม่มีห้องว่างตอนนี้', 'No vacant rooms right now')}</h3>
                <p>{t('เป็นเจ้าของหอหรือจะปล่อยต่อสัญญา? ลงประกาศได้ฟรี ไม่มีค่าบริการ', 'Own a dorm or want to pass on your lease? Post for free, no fees.')}</p>
                <Link href="/post/new" className="btn"><Icon name="plus" size={17} />{t('ลงประกาศฟรี', 'Post for free')}</Link>
              </>}
            </div>
          )}
          {shown.map(({ p, rooms }) => (
            <PostCard key={p.id} p={p} rooms={rooms} lockedSet={lockedSet} liked={liked.has(p.id)} uid={user?.id ?? null} amenityLabels={amen.labels} lang={lang} />
          ))}
        </div>
        {pages > 1 && (
          <nav className="pager" aria-label={t('หน้าผลค้นหา', 'Result pages')}>
            {page > 1 && <Link href={pageHref(page - 1)} className="btn ghost">{t('‹ ก่อนหน้า', '‹ Previous')}</Link>}
            <span>{t(`หน้า ${page} / ${pages}`, `Page ${page} of ${pages}`)}</span>
            {page < pages && <Link href={pageHref(page + 1)} className="btn ghost">{t('ถัดไป ›', 'Next ›')}</Link>}
          </nav>
        )}
      </div>
    </section>
  );
}
