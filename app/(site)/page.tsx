import type { Metadata } from 'next';
import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import PostCard from '@/components/site/PostCard';
import Icon from '@/components/site/Icon';
import { AREAS, KINDS } from '@/lib/config';
import type { Post } from '@/lib/db';
import { getActivePosts, getLockedRoomIds, getUserRatings, type Rating } from '@/lib/public-cache';
import { LISTING_KINDS, asKind, filterListings } from '@/lib/listing-filter';
import { getAmenities } from '@/lib/amenities-server';
import { DEFAULT_THEME } from '@/lib/theme';
import { getTheme } from '@/lib/theme-server';
import { getLang, getT } from '@/lib/i18n-server';
import { homeMeta, siteJsonLd, siteUrl } from '@/lib/seo';
import { KIND_L, amenEn, pick, place } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  const { title, description } = homeMeta(lang);
  return {
    title,
    description,
    alternates: { canonical: '/' }, // หน้าที่มีตัวกรอง (?kind=… ฯลฯ) นับรวมเป็นหน้าแรกหน้าเดียว
    openGraph: { type: 'website', siteName: 'HorSure', title, description, url: '/', locale: lang === 'en' ? 'en_US' : 'th_TH', images: ['/hero.jpg'] },
  };
}

type SP = { area?: string; zone?: string; kind?: string; ac?: string; b?: string; max?: string; sort?: string; g?: string; bed?: string; am?: string | string[] };

/** ช่วงงบต่อเดือน (บาท) · ไม่มี max = ขึ้นไป */
const BUDGETS = [
  { k: '1000-2000', n: ['1,000 – 2,000 บาท', '฿1,000 – 2,000'], min: 1000, max: 2000 },
  { k: '2000-3000', n: ['2,000 – 3,000 บาท', '฿2,000 – 3,000'], min: 2000, max: 3000 },
  { k: '3000-4000', n: ['3,000 – 4,000 บาท', '฿3,000 – 4,000'], min: 3000, max: 4000 },
  { k: '4000-', n: ['4,000 บาทขึ้นไป', '฿4,000 and up'], min: 4000, max: 0 },
] as const;
/** จำนวนห้องนอน (เฉพาะแท็บบ้านเช่า) · 1–3 = ตรงตัว · 4 = 4 ห้องขึ้นไป */
const BEDS = [
  { k: '1', n: ['1 ห้องนอน', '1 bedroom'] },
  { k: '2', n: ['2 ห้องนอน', '2 bedrooms'] },
  { k: '3', n: ['3 ห้องนอน', '3 bedrooms'] },
  { k: '4', n: ['4 ห้องนอนขึ้นไป', '4+ bedrooms'] },
] as const;
const SORTS = [['', ['ล่าสุด', 'Newest']], ['lo', ['ราคาต่ำ → สูง', 'Price low → high']], ['hi', ['ราคาสูง → ต่ำ', 'Price high → low']]] as const;

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const f = await searchParams;
  const [{ sb, user }, { lang, t }] = await Promise.all([getMe(), getT()]);

  // รายการประกาศ/ห้องล็อก/สิ่งอำนวยความสะดวกอ่านจากแคชฝั่งเซิร์ฟเวอร์ (ทุกคนเห็นเหมือนกัน) แล้วกรองในหน่วยความจำ
  // ฐานข้อมูลทำงานแค่ครั้งเดียวต่อรอบแคช ไม่ใช่ทุกครั้งที่มีคนเปิดหน้า
  let error = false;
  const [all, locked, theme, { data: favs }, amen, ratings] = await Promise.all([
    getActivePosts().catch(() => { error = true; return [] as Post[]; }),
    getLockedRoomIds().catch(() => [] as number[]),
    getTheme(),
    user ? sb.from('favorites').select('post_id').eq('user_id', user.id) : Promise.resolve({ data: [] as { post_id: number }[] }),
    getAmenities(),
    getUserRatings().catch(() => ({}) as Record<string, Rating>),
  ]);
  // ช่องที่ 4 ต่างกันตามแท็บ: บ้านเช่า = จำนวนห้องนอน · แท็บอื่น = ประเภทหอ (g)
  // อ่านเฉพาะ param ของแท็บปัจจุบัน กันค่าที่ค้างมาจากอีกแท็บกรองผิด
  const isHouse = f.kind === 'house';
  const g = !isHouse && (f.g === 'female' || f.g === 'male') ? f.g : '';
  const bed = isHouse && BEDS.some((x) => x.k === f.bed) ? Number(f.bed) : 0;
  const am = (Array.isArray(f.am) ? f.am : f.am ? [f.am] : []).filter((a) => amen.all.some((x) => x.key === a));
  const lockedSet = new Set<number>(locked);
  const liked = new Set<number>((favs ?? []).map((x) => x.post_id));

  // กรองระดับห้อง: แอร์/พัดลม งบ และจำนวนห้องนอน (บ้านเช่า) · โพสต์ต้องมีห้องที่ตรงเงื่อนไขอย่างน้อย 1 ห้อง
  const bud = BUDGETS.find((x) => x.k === f.b);
  const min = bud?.min ?? 0;
  const max = bud ? bud.max : Number(f.max) || 0; // f.max = ลิงก์แบบเก่า
  const kind = asKind(f.kind);
  const cond = { area: f.area, zone: f.zone, ac: f.ac, min, max, g, bed, am };
  const posts = filterListings(all, kind, cond);
  // จำนวนประกาศบนแต่ละแท็บ ตามตัวกรองที่เลือกไว้ (โซน งบ ฯลฯ) = จำนวนที่จะเจอเมื่อกดแท็บนั้น
  const count: Record<string, number> = { all: filterListings(all, null, cond).length };
  for (const k of LISTING_KINDS) count[k] = filterListings(all, k, cond).length;
  const minPrice = (x: (typeof posts)[number]) => Math.min(...x.rooms.map((r) => r.month_price)); // งบ/เรียงราคา ใช้ค่าห้องต่อเดือน ตรงกับราคาบนการ์ด
  if (f.sort === 'lo') posts.sort((a, b) => minPrice(a) - minPrice(b));
  else if (f.sort === 'hi') posts.sort((a, b) => minPrice(b) - minPrice(a));
  else posts.sort((a, b) => +new Date(b.p.created_at) - +new Date(a.p.created_at));

  const kindTab = (k: string) => {
    const sp = new URLSearchParams();
    Object.entries({ ...f, kind: k }).forEach(([key, v]) => (Array.isArray(v) ? v : [v]).forEach((x) => x && sp.append(key, x)));
    if (k === 'all') sp.delete('kind');
    // ไม่พาตัวกรองช่องที่ 4 ข้ามแท็บ (ห้องนอนใช้กับบ้านเช่าเท่านั้น · ประเภทหอไม่ใช้กับบ้านเช่า)
    if (k === 'house') sp.delete('g'); else sp.delete('bed');
    return `/?${sp}`;
  };

  const filtered = !!(f.area || f.zone || (f.kind && f.kind !== 'all') || f.ac || f.b || f.max || g || bed || am.length);
  const sortHref = (v: string) => {
    const sp = new URLSearchParams();
    Object.entries({ ...f, sort: v }).forEach(([key, x]) => (Array.isArray(x) ? x : [x]).forEach((y) => y && sp.append(key, y)));
    return `/?${sp}#results`;
  };
  const kindIcon = { all: 'home', rent: 'bed', house: 'house', resale: 'swap' } as const;

  const card = ({ p, rooms }: (typeof posts)[number]) => (
    <PostCard key={p.id} p={p} rooms={rooms} lockedSet={lockedSet} liked={liked.has(p.id)} uid={user?.id ?? null} amenityLabels={amen.labels} lang={lang} rating={ratings[p.owner_id]} />
  );

  return (
    <section className="home2">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd(siteUrl())) }} />
      <div className="hx">
        <div className="hx-bg" aria-hidden="true" />
        <div className="wrap hx-in">
          <h1 className="hx-title">
            <span className="b2">{t('มหาสารคาม', 'Maha Sarakham')}<svg className="swoosh" viewBox="0 0 300 18" aria-hidden="true"><path d="M3 13C80 4 190 2 297 8" /></svg></span>
            <svg className="spark" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 22 3 12M17 15l1-12M26 20l10-8" /></svg>
          </h1>
          {/* ข้อความหัวเว็บแอดมินตั้งเป็นภาษาไทย · โหมดอังกฤษใช้ข้อความแปลคงที่ */}
          <p className="hx-tag">&ldquo;{lang === 'en' ? 'Easy dorm & house hunting near MSU and in Maha Sarakham town' : theme?.hero_title || DEFAULT_THEME.title}&rdquo;</p>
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
              const on = (kind ?? 'all') === k;
              return <Link key={k} href={kindTab(k)} role="tab" aria-selected={on} className={on ? 'on' : undefined}><Icon name={kindIcon[k as keyof typeof kindIcon]} size={19} /><span>{pick(lang, KIND_L[k as keyof typeof KIND_L])}{!error && <small className="tab-n"> {count[k]}</small>}</span></Link>;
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
            {isHouse
              ? <div><label htmlFor="sBed">{t('จำนวนห้องนอน', 'Bedrooms')}</label>
                <select id="sBed" name="bed" defaultValue={bed ? String(bed) : ''}><option value="">{t('ทั้งหมด', 'All')}</option>{BEDS.map((x) => <option key={x.k} value={x.k}>{pick(lang, x.n)}</option>)}</select></div>
              : <div><label htmlFor="sG">{t('ประเภทหอ', 'Dorm type')}</label>
                <select id="sG" name="g" defaultValue={g}><option value="">{t('ทั้งหมด', 'All')}</option><option value="female">{t('รับผู้หญิง', 'Women')}</option><option value="male">{t('รับผู้ชาย', 'Men')}</option></select></div>}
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
          <h2><span className="ri"><Icon name="megaphone" size={22} /></span>{t('พบ', 'Found')} <b>{posts.length}</b> {t('ประกาศ', posts.length === 1 ? 'listing' : 'listings')}{kind ? <small> · {pick(lang, KIND_L[kind])}</small> : null}</h2>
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
                <p>{t('เป็นเจ้าของหอ บ้านเช่า หรือจะปล่อยต่อสัญญา? ลงประกาศได้ฟรี ไม่มีค่าบริการ', 'Own a dorm or a house, or want to pass on your lease? Post for free, no fees.')}</p>
                <Link href="/post/new" className="btn"><Icon name="plus" size={17} />{t('ลงประกาศฟรี', 'Post for free')}</Link>
              </>}
            </div>
          )}
          {/* แท็บ "ทั้งหมด" แยกเป็นหมวดตามประเภท · แท็บอื่นมีประเภทเดียว */}
          {kind ? posts.map(card) : LISTING_KINDS.map((k) => {
            const list = posts.filter((x) => x.p.kind === k);
            return list.length > 0 && (
              <section className="kgroup" key={k} aria-labelledby={`kg-${k}`}>
                <div className="kg-head">
                  <h3 id={`kg-${k}`}><Icon name={kindIcon[k]} size={20} />{pick(lang, KIND_L[k])} <small>{list.length} {t('ประกาศ', list.length === 1 ? 'listing' : 'listings')}</small></h3>
                  <Link href={kindTab(k)}>{t(`ดูเฉพาะ${KIND_L[k][0]}`, 'Show only these')}<Icon name="right" size={16} /></Link>
                </div>
                {list.map(card)}
              </section>
            );
          })}
        </div>
        <section className="about" aria-labelledby="about">
          <h2 id="about">{t('หอชัวร์ (HorSure) คืออะไร', 'What is HorSure?')}</h2>
          <p>{homeMeta(lang).description}</p>
          <p>{t('เจ้าของหอ เจ้าของบ้านเช่า และคนที่อยากปล่อยต่อสัญญา ลงประกาศได้ฟรี', 'Dorm owners, landlords and tenants passing on a lease can post for free.')}</p>
        </section>
      </div>
    </section>
  );
}
