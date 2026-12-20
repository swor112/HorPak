import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { AREAS } from '@/lib/config';
import { POST_SELECT, baht, bookingFee, pct, photoUrl, roomPrice, type Post, type RequestRow, type Settings } from '@/lib/db';
import RequestBox from './RequestBox';
import ReportPost from './ReportPost';
import FavButton from '@/components/site/FavButton';
import PhotoGallery from '@/components/site/PhotoGallery';
import ReviewForm from './ReviewForm';
import ReviewReply from './ReviewReply';
import ReportReview from './ReportReview';
import { amenityLabel, isGoogleMapsUrl } from '@/lib/amenities';
import { getLang, getT } from '@/lib/i18n-server';
import { GENDER_L, KIND_L, amenEn, fmtTimeL, pick, place } from '@/lib/i18n';
import { getAmenities } from '@/lib/amenities-server';
import { getLockedRoomIds, getPublicPost, getPublicReviews, getSettings, type PublicReview } from '@/lib/public-cache';
import { postMeta } from '@/lib/seo';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

/** ชื่อ คำอธิบาย และรูปปกตอนแชร์ลิงก์ประกาศ (LINE/Facebook) และในผลค้นหา Google · อ่านจากแคชสาธารณะเดียวกับตัวหน้า */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const [p, lang] = await Promise.all([getPublicPost(Number(id)).catch(() => null), getLang()]);
  if (!p) return { robots: { index: false } };
  const m = postMeta(p, lang);
  const url = `/p/${p.id}`;
  return {
    title: m.title,
    description: m.description,
    alternates: { canonical: url },
    // ประกาศที่ปิดหรือถูกซ่อน: เปิดดูได้แต่ไม่ให้ขึ้นผลค้นหา
    robots: m.indexable ? undefined : { index: false },
    openGraph: {
      type: 'website', url, siteName: lang === 'en' ? 'HorSure Maha Sarakham' : 'หอชัวร์ มหาสารคาม', locale: lang === 'en' ? 'en_US' : 'th_TH',
      title: m.title, description: m.description, images: [m.image],
    },
    twitter: { card: 'summary_large_image', title: m.title, description: m.description, images: [m.image] },
  };
}

export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ room?: string }> }) {
  const { id } = await params;
  const { room: roomParam } = await searchParams;
  const [{ sb, user, profile, aal }, { lang, t }] = await Promise.all([getMe(), getT()]);
  const ac = (air: boolean) => (air ? t('แอร์', 'Air-con') : t('พัดลม', 'Fan'));
  const isAdmin = profile?.role === 'admin' && aal === 'aal2' && !profile.banned_at;
  const pid = Number(id);
  // ข้อมูลสาธารณะอ่านจากแคช (ทุกคนเห็นเหมือนกัน) · ผู้ที่ล็อกอินอยู่เห็นสถานะห้องล็อกแบบสด เพราะอาจกำลังจะจอง
  const [pub, locked, s, { data: fav }] = await Promise.all([
    getPublicPost(pid).catch(() => null),
    user ? sb.rpc('locked_room_ids').then((r) => (r.data as number[] | null) ?? []) : getLockedRoomIds().catch(() => [] as number[]),
    getSettings().catch(async () => (await sb.from('app_settings').select('*').single()).data as Settings),
    user ? sb.from('favorites').select('post_id').eq('user_id', user.id).eq('post_id', pid).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  // เจ้าของโพสต์/แอดมิน หรือโพสต์ที่คนทั่วไปไม่เห็น (ซ่อน/ปิด) → อ่านสดตามสิทธิ์ของผู้ใช้ จะได้เห็นที่แก้ไปล่าสุดทันที
  const live = !!user && (!pub || pub.owner_id === user.id || isAdmin);
  const data = live ? ((await sb.from('posts').select(POST_SELECT).eq('id', pid).maybeSingle()).data as unknown as Post | null) : pub;
  const { labels: amenLabels, all: amenAll } = await getAmenities();
  // เรียงตามลำดับที่แอดมินตั้ง · มี (เขียว) ก่อน แล้วค่อยไม่มี (แดง)
  const amenRank = new Map(amenAll.map((a, i) => [a.key, i]));
  const byRank = (ks: string[] = []) => [...ks].sort((a, b) => (amenRank.get(a) ?? 1e9) - (amenRank.get(b) ?? 1e9));
  type Rv = PublicReview;
  const RV = 'id,author_label,stars,body,hidden,created_at,updated_at,owner_reply,owner_reply_at';
  const [rvData, { data: myRv }] = await Promise.all([
    live ? sb.from('reviews').select(RV).eq('post_id', pid).eq('hidden', false).order('created_at', { ascending: false }).limit(100).then((r) => (r.data ?? []) as Rv[])
      : getPublicReviews(pid).catch(() => [] as Rv[]),
    user ? sb.from('reviews').select(RV).eq('post_id', pid).eq('author_id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const reviews = rvData;
  const myReview = (myRv as Rv | null) ?? null;
  if (!data) notFound();
  const p = data;
  // บ้านเช่านับเป็น "หลัง" และช่องชั้นคือจำนวนชั้นของบ้าน
  const hs = p.kind === 'house';
  const unitL = hs ? t('หลัง', 'House') : t('ห้อง', 'Room');
  const lockedSet = new Set<number>(locked);
  const rooms = [...p.rooms].sort((a, b) => a.room_no.localeCompare(b.room_no, 'th', { numeric: true }));
  const photos = [...p.post_photos].sort((a, b) => a.sort - b.sort);

  let mine: RequestRow[] = [];
  let activeCount = 0;
  let pendingSlip = new Set<number>();
  const paidOf = new Map<number, number>();
  if (user) {
    const [{ data: rq }, { data: pays }] = await Promise.all([
      sb.from('requests').select('*').eq('student_id', user.id).order('created_at', { ascending: false }),
      sb.from('payments').select('id,request_id,status').eq('payer_id', user.id).in('status', ['pending', 'approved']).order('id', { ascending: false }),
    ]);
    const all = (rq ?? []) as RequestRow[];
    activeCount = all.filter((r) => r.status === 'stpay').length;
    mine = all.filter((r) => rooms.some((x) => x.id === r.room_id));
    pendingSlip = new Set((pays ?? []).filter((x) => x.status === 'pending').map((x) => x.request_id as number));
    for (const x of pays ?? []) if (x.status === 'approved' && x.request_id && !paidOf.has(x.request_id)) paidOf.set(x.request_id, x.id);
  }
  const isOwner = user?.id === p.owner_id;
  // ห้องที่กำลังชำระค่าจองอยู่แสดงก่อน · ห้องที่จองสำเร็จแล้วกดดูได้จากตาราง (ห้องที่แสดงแรกคือห้องว่างห้องถัดไป)
  const myActive = mine.find((r) => r.status === 'stpay');
  const available = rooms.filter((r) => r.status === 'available');
  // ห้องที่เลือก: จาก ?room= หรือห้องที่ฉันขอไว้ หรือห้องว่างห้องแรกที่ไม่ถูกล็อก
  const picked = rooms.find((r) => String(r.id) === roomParam)
    ?? rooms.find((r) => r.id === myActive?.room_id)
    ?? available.find((r) => !lockedSet.has(r.id)) ?? available[0] ?? rooms[0];
  const myReq = mine.find((r) => r.room_id === picked?.id);
  // ขอห้องเดิมซ้ำต้องเว้นระยะ (ฐานข้อมูลบังคับซ้ำ) · ส่งเวลาที่ขอได้อีกไปให้ปุ่มนับถอยหลัง
  const lastAsk = mine.filter((r) => r.room_id === picked?.id).reduce((m, r) => Math.max(m, +new Date(r.created_at)), 0);
  const againAtMs = lastAsk ? lastAsk + (Number(s.rerequest_cooldown_h) || 0) * 3600e3 : 0;
  const againAt = againAtMs > Date.now() ? new Date(againAtMs).toISOString() : null;
  const others = available.filter((r) => r.id !== picked?.id && !lockedSet.has(r.id));
  const stars = reviews.length ? (reviews.reduce((a, r) => a + r.stars, 0) / reviews.length).toFixed(1) : null;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: reviews.filter((r) => r.stars === n).length }));
  // ลูกค้า = เคยจองห้องในโพสต์นี้และชำระค่าจองแล้ว (ฐานข้อมูลตรวจซ้ำตอนส่งรีวิว)
  const customer = mine.some((r) => !!r.discount_code);
  // ฐานข้อมูลบังคับเป็น Google Maps แล้ว ตรวจซ้ำก่อนใส่ href กันค่าที่หลุดมา (เช่น javascript:)
  const mapUrl = p.map_url && isGoogleMapsUrl(p.map_url) ? p.map_url : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.dorm_name} ${p.zone} มหาสารคาม`)}`;

  return (
    <div className="wrap" style={{ paddingTop: 16 }}>
      <div className="crumb"><Link href="/">{t('หน้าแรก', 'Home')}</Link> › {place(lang, 'มหาสารคาม')} › {place(lang, AREAS[p.area].n)} › {t('โซน', '')}{place(lang, p.zone)}</div>
      {p.admin_hidden && <div className="alert red"><b>{t('ประกาศนี้ถูกซ่อนโดยทีมงาน', 'This listing was hidden by our team')}</b> {t('เหตุผล:', 'Reason:')} {p.admin_reason}{isOwner && <>. {t('แก้แล้ว', 'Fixed it?')} <Link href="/support">{t('บอกทีมงาน', 'Tell our team')}</Link></>}</div>}
      {!p.admin_hidden && p.status !== 'active' && <div className="alert red">{t('ประกาศนี้ปิดชั่วคราว', 'This listing is temporarily closed')}{isOwner && <> {t('เปิดกลับได้ที่', '— reopen it in')} <Link href="/seller">{t('ประกาศของฉัน', 'My listings')}</Link></>}</div>}
      {isOwner && <div className="alert ok owner-bar"><span><b>{t('นี่คือประกาศของคุณ', 'This is your listing')}</b></span><span className="ob-act"><Link className="btn" href={`/post/${p.id}/edit`}>{t('แก้ไขประกาศ', 'Edit listing')}</Link><Link className="btn sec" href={`/seller?tab=${p.kind === 'resale' ? 'resale' : 'owner'}`}>{t('ประกาศของฉัน', 'My listings')}</Link></span></div>}
      {isAdmin && <div className="alert lock-a">{t('แอดมิน:', 'Admin:')} <Link href={`/post/${p.id}/edit`}>{t('แก้ไข', 'Edit')}</Link> {t('หรือ', 'or')} <Link href={`/admin?tab=posts&q=${encodeURIComponent(p.dorm_name)}`}>{t('ซ่อน/ลบ', 'Hide/delete')}</Link></div>}
      <PhotoGallery urls={photos.map((ph) => photoUrl(ph.path))} />
      <div className="det"><div>
        <div className="box">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
            <h1>{p.dorm_name}</h1>
            {!isOwner && <FavButton postId={p.id} liked={!!fav} uid={user?.id ?? null} label />}
          </div>
          <div style={{ fontSize: 16, fontWeight: 500, marginBottom: 4 }}>{pick(lang, KIND_L[p.kind])} · {p.kind === 'house' ? t(`ว่าง ${available.length} หลัง`, `${available.length} houses free`) : p.kind === 'rent' ? t(`${available.length} ห้องว่าง`, `${available.length} rooms free`) : t(`ห้อง ${rooms[0]?.room_no}`, `Room ${rooms[0]?.room_no}`)}</div>
          <div className="loc" style={{ marginBottom: 8 }}>{t('โซน', '')}{place(lang, p.zone)}, {place(lang, AREAS[p.area].n)}, {place(lang, 'มหาสารคาม')}{p.distance_text ? ` · ${p.distance_text}` : ''}</div>
          <a href={mapUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 14 }}>{t('เปิดแผนที่', 'Open map')}</a>
          <div className="note" style={{ margin: '8px 0' }}>{t('ผู้ลงประกาศ:', 'Posted by:')} <b style={{ color: 'var(--ink)' }}>{p.poster_name}</b></div>
          <div className="badges" style={{ padding: 0 }}>
            {p.kind !== 'resale' && p.gender !== 'mixed' && <span className="pill">{pick(lang, GENDER_L[p.gender])}</span>}
            <span className="vb">{t('ยืนยันตัวตนผู้ลงประกาศแล้ว', 'Poster ID-verified')}</span>
            {p.has_document && <span className="vb">{p.kind === 'resale' ? t('แนบสัญญาเช่าแล้ว', 'Lease attached') : t('ตรวจสอบที่พักแล้ว', p.kind === 'house' ? 'Property verified' : 'Dorm verified')}</span>}
          </div>
          {!isOwner && !isAdmin && <ReportPost postId={p.id} loggedIn={!!user} />}
        </div>

        {(p.description || p.amenities?.length > 0 || p.amenities_no?.length > 0) && (
          <div className="box"><h2>{t('รายละเอียดหอ', 'About this dorm')}</h2>
            {(p.amenities?.length > 0 || p.amenities_no?.length > 0) && <div className="amen-list">
              {byRank(p.amenities).map((k) => { const n = amenEn(lang, k, amenityLabel(amenLabels, k)); return <span key={k} className="amen-chip yes" aria-label={t(`มี${n}`, `Has ${n}`)}><i aria-hidden>✓</i>{n}</span>; })}
              {byRank(p.amenities_no).map((k) => { const n = amenEn(lang, k, amenityLabel(amenLabels, k)); return <span key={k} className="amen-chip no" aria-label={t(`ไม่มี${n}`, `No ${n}`)}><i aria-hidden>✗</i>{n}</span>; })}
            </div>}
            {p.description && <p className="desc">{p.description}</p>}
          </div>
        )}

        <div className="box"><h2>{p.kind === 'house' ? t('เลือกหลัง', 'Choose a house') : p.kind === 'rent' ? t('เลือกห้อง', 'Choose a room') : t('รายละเอียดห้องและสัญญา', 'Room & lease details')}</h2>
          <table className="rooms-t"><thead><tr><th>{unitL}</th>{hs && <th>{t('ห้องนอน', 'Bedrooms')}</th>}<th>{hs ? t('จำนวนชั้น', 'Storeys') : t('ชั้น', 'Floor')}</th><th>{t('ประเภท', 'Type')}</th>{p.kind === 'resale' && <th>{t('มูลค่าสัญญา', 'Lease price')}</th>}<th>{hs ? t('ค่าเช่า/เดือน', 'Rent/month') : t('ค่าห้อง/เดือน', 'Rent/month')}</th><th>{t('ประกัน', 'Deposit')}</th><th>{t('สถานะ', 'Status')}</th></tr></thead>
            <tbody>{rooms.map((r) => {
              const lk = lockedSet.has(r.id); const me = mine.find((x) => x.room_id === r.id && ['stpay', 'open'].includes(x.status));
              return (
                <tr key={r.id} className={r.id === picked?.id ? 'on' : ''}>
                  <td><Link href={`/p/${p.id}?room=${r.id}`}><b>{r.room_no}</b></Link></td>{hs && <td>{r.bedrooms ?? '-'}</td>}<td>{r.floor}</td><td>{ac(r.is_air)}</td>
                  {p.kind === 'resale' && <td><b>{baht(roomPrice(p, r))} {t('บ.', '฿')}</b></td>}<td>{baht(r.month_price)} {t('บ.', '฿')}</td><td>{baht(r.deposit)} {t('บ.', '฿')}</td>
                  <td>{r.status === 'rented' ? <span className="pill red">{t('เต็ม', 'Taken')}</span>
                    : r.status === 'reserved' ? <span className="pill resv">{t('ติดจอง', 'Reserved')}{me?.status === 'open' ? t(' (คุณจอง)', ' (yours)') : ''}</span>
                    : me ? <span className="pill lockp">{t('ล็อกไว้ให้คุณ รอชำระ', 'Held for you, awaiting payment')}</span>
                    : lk ? <span className="pill lockp">{t('มีผู้สนใจกำลังจอง', 'Someone is booking')}</span> : <span className="pill ok">{t('ว่าง', 'Available')}</span>}</td>
                </tr>);
            })}</tbody></table>
          <table className="kv" style={{ marginTop: 12 }}>
            <tbody>
              <tr><th>{t('ค่าน้ำ', 'Water')}</th><td>{p.water_rate} {t('บาท/หน่วย', '฿/unit')}</td></tr><tr><th>{t('ค่าไฟ', 'Electricity')}</th><td>{p.elec_rate} {t('บาท/หน่วย', '฿/unit')}</td></tr>
              {p.kind === 'resale' ? <tr><th>{t('สัญญาสิ้นสุด', 'Lease ends')}</th><td>{p.contract_end?.slice(0, 7)}</td></tr> : <tr><th>{t('ของแถมเมื่อจองผ่านเว็บ', 'Perk for booking online')}</th><td>{p.perk || '-'}</td></tr>}
            </tbody></table>
          {p.kind === 'resale' && <p className="note">{t('การขายต่อสัญญาต้องได้รับความยินยอมจากหอพัก ผู้รับช่วงควรสอบถามหอพักก่อนชำระค่าสัญญา (ค่าจองคืนได้เต็มจำนวนถ้าไม่ได้ข้อสรุป)', 'A lease transfer needs the dorm\'s consent. Check with the dorm before paying for the lease (the booking fee is fully refundable if it falls through).')}</p>}
        </div>

        <div className="box" id="reviews"><h2>{t('รีวิวจากลูกค้า', 'Customer reviews')}</h2>
          {stars ? (
            <div className="revsum">
              <div className="big"><b>{stars}</b><span className="stars">{'★'.repeat(Math.round(Number(stars)))}<span className="dim">{'★'.repeat(5 - Math.round(Number(stars)))}</span></span><span className="note" style={{ margin: 0 }}>{reviews.length} {t('รีวิว', 'reviews')}</span></div>
              <div className="bars5">{dist.map((d) => (
                <div key={d.n}><span>{d.n} ★</span><i><em style={{ width: `${(d.c / reviews.length) * 100}%` }} /></i><span>{d.c}</span></div>
              ))}</div>
            </div>
          ) : <p className="note" style={{ marginTop: -6 }}>{t('ยังไม่มีรีวิว ลูกค้าที่จองผ่านเว็บจะรีวิวได้', 'No reviews yet. Customers who book through the site can leave one.')}</p>}
          <ReviewForm postId={p.id} loggedIn={!!user} isOwner={isOwner} customer={customer}
            mine={myReview ? { stars: myReview.stars, body: myReview.body, hidden: myReview.hidden } : null} />
          {myReview && <div id={`rv${myReview.id}`}><ReviewReply reviewId={myReview.id} reply={myReview.owner_reply} replyAt={myReview.owner_reply_at} isOwner={false} /></div>}
          {isOwner && reviews.some((r) => !r.owner_reply) && <p className="note">{t(`ยังไม่ได้ตอบ ${reviews.filter((r) => !r.owner_reply).length} รีวิว · การตอบรีวิวช่วยให้ผู้หาห้องมั่นใจมากขึ้น`, `${reviews.filter((r) => !r.owner_reply).length} reviews without a reply · replying builds trust with renters`)}</p>}
          <div className="revlist">
            {reviews.filter((r) => r.id !== myReview?.id).map((r) => (
              <div className="rev" key={r.id} id={`rv${r.id}`}>
                <div className="rh"><span className="stars">{'★'.repeat(r.stars)}<span className="dim">{'★'.repeat(5 - r.stars)}</span></span>
                  <span className="vb">{r.author_label}</span><span className="note" style={{ margin: 0 }}>{fmtTimeL(lang, r.created_at)}{r.updated_at && t(' · แก้ไขแล้ว', ' · edited')}</span></div>
                <p>{r.body}</p>
                <ReviewReply reviewId={r.id} reply={r.owner_reply} replyAt={r.owner_reply_at} isOwner={isOwner} />
                {/* รีวิวของตัวเองถูกกรองออกจากรายการนี้แล้ว · แอดมินซ่อนได้เองในหน้าแอดมิน */}
                {!isAdmin && <ReportReview reviewId={r.id} postId={p.id} loggedIn={!!user} />}
              </div>
            ))}
          </div>
        </div>
      </div>

      <aside className="side"><div className="box">
        {picked && <>
          {p.kind === 'resale' && <div className="note" style={{ margin: 0 }}>{t('มูลค่าสัญญา (ราคาขายต่อ)', 'Lease price (resale)')}</div>}
          <div className="price">{baht(roomPrice(p, picked))} <small>{p.kind === 'resale' ? t('บาท', '฿') : t('บาท/เดือน', '฿/month')}</small></div>
          <div className="note" style={{ margin: 0 }}>{unitL} {picked.room_no}{hs && picked.bedrooms ? <> · {t(`${picked.bedrooms} ห้องนอน`, `${picked.bedrooms} bedroom${picked.bedrooms === 1 ? '' : 's'}`)}</> : null} · {ac(picked.is_air)} {hs ? t(`${picked.floor} ชั้น`, `${picked.floor} storey${picked.floor === 1 ? '' : 's'}`) : <>{t('ชั้น', 'floor')} {picked.floor}</>}{p.kind === 'resale' && <> · {t('ค่าห้อง', 'rent')} {t(`${baht(picked.month_price)} บาท/เดือน`, `฿${baht(picked.month_price)}/month`)}</>} · {t('ประกัน', 'deposit')} {t(`${baht(picked.deposit)} บาท`, `฿${baht(picked.deposit)}`)}</div>
          <RequestBox
            loggedIn={!!user} isOwner={isOwner} banned={!!profile?.banned_at} postId={p.id} roomId={picked.id} roomNo={picked.room_no} resale={p.kind === 'resale'} house={hs}
            roomAvailable={picked.status === 'available' && p.status === 'active' && !p.admin_hidden} locked={lockedSet.has(picked.id)}
            roomStatus={picked.status} holdH={s.reserve_hold_h}
            myReq={myReq ?? null} activeCount={activeCount} maxReq={s.max_active_requests} againAt={againAt}
            fee={myReq?.student_fee ?? bookingFee(s, p, picked)} ratePct={pct(s.booking_rate)} payMin={s.booking_pay_min}
            uid={user?.id ?? null} pendingSlip={!!myReq && pendingSlip.has(myReq.id)} paidId={myReq ? paidOf.get(myReq.id) ?? null : null}
            others={others.map((r) => ({ id: r.id, label: `${unitL} ${r.room_no} · ${ac(r.is_air)}`, price: roomPrice(p, r) }))}
          />
        </>}
      </div></aside></div>
    </div>
  );
}
