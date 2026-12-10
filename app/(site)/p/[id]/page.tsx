import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { AREAS, KINDS } from '@/lib/config';
import { POST_SELECT, baht, bookingFee, pct, photoUrl, roomPrice, type Post, type RequestRow, type Settings } from '@/lib/db';
import RequestBox from './RequestBox';
import ReportPost from './ReportPost';
import FavButton from '@/components/site/FavButton';
import ReviewForm from './ReviewForm';
import { fmtTime } from '@/lib/db';
import { GENDERS, amenityLabel } from '@/lib/amenities';
import { getAmenities } from '@/lib/amenities-server';

export const dynamic = 'force-dynamic';

export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ room?: string }> }) {
  const { id } = await params;
  const { room: roomParam } = await searchParams;
  const { sb, user, profile, aal } = await getMe();
  const isAdmin = profile?.role === 'admin' && aal === 'aal2' && !profile.banned_at;
  const [{ data }, { data: locked }, { data: st }, { data: fav }] = await Promise.all([
    sb.from('posts').select(POST_SELECT).eq('id', Number(id)).maybeSingle(),
    sb.rpc('locked_room_ids'),
    sb.from('app_settings').select('*').single(),
    user ? sb.from('favorites').select('post_id').eq('user_id', user.id).eq('post_id', Number(id)).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { labels: amenLabels } = await getAmenities(sb);
  type Rv = { id: number; author_label: string; stars: number; body: string; hidden: boolean; created_at: string; updated_at: string | null };
  const [{ data: rvData }, { data: myRv }] = await Promise.all([
    sb.from('reviews').select('id,author_label,stars,body,hidden,created_at,updated_at')
      .eq('post_id', Number(id)).eq('hidden', false).order('created_at', { ascending: false }).limit(100),
    user ? sb.from('reviews').select('id,author_label,stars,body,hidden,created_at,updated_at').eq('post_id', Number(id)).eq('author_id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const reviews = (rvData ?? []) as Rv[];
  const myReview = (myRv as Rv | null) ?? null;
  if (!data) notFound();
  const p = data as unknown as Post;
  const s = st as Settings;
  const lockedSet = new Set<number>((locked as number[] | null) ?? []);
  const rooms = [...p.rooms].sort((a, b) => a.room_no.localeCompare(b.room_no, 'th', { numeric: true }));
  const photos = [...p.post_photos].sort((a, b) => a.sort - b.sort);

  let mine: RequestRow[] = [];
  let activeCount = 0;
  let pendingSlip = new Set<number>();
  if (user) {
    const [{ data: rq }, { data: pays }] = await Promise.all([
      sb.from('requests').select('*').eq('student_id', user.id).order('created_at', { ascending: false }),
      sb.from('payments').select('request_id').eq('payer_id', user.id).eq('status', 'pending'),
    ]);
    const all = (rq ?? []) as RequestRow[];
    activeCount = all.filter((r) => r.status === 'stpay').length;
    mine = all.filter((r) => rooms.some((x) => x.id === r.room_id));
    pendingSlip = new Set((pays ?? []).map((x) => x.request_id as number));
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
  const mapUrl = p.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.dorm_name} ${p.zone} มหาสารคาม`)}`;

  return (
    <div className="wrap" style={{ paddingTop: 16 }}>
      <div className="crumb"><Link href="/">หน้าแรก</Link> › มหาสารคาม › {AREAS[p.area].n} › โซน{p.zone}</div>
      {p.admin_hidden && <div className="alert red"><b>ประกาศนี้ถูกซ่อนโดยทีมงาน</b> เหตุผล: {p.admin_reason}{isOwner && <>. แก้แล้ว <Link href="/support">บอกทีมงาน</Link></>}</div>}
      {!p.admin_hidden && p.status !== 'active' && <div className="alert red">ประกาศนี้ปิดชั่วคราว{isOwner && <> เปิดกลับได้ที่ <Link href="/seller">ประกาศของฉัน</Link></>}</div>}
      {isOwner && <div className="alert ok owner-bar"><span><b>นี่คือประกาศของคุณ</b></span><span className="ob-act"><Link className="btn" href={`/post/${p.id}/edit`}>แก้ไขประกาศ</Link><Link className="btn sec" href={`/seller?tab=${p.kind === 'resale' ? 'resale' : 'owner'}`}>ประกาศของฉัน</Link></span></div>}
      {isAdmin && <div className="alert lock-a">แอดมิน: <Link href={`/post/${p.id}/edit`}>แก้ไข</Link> หรือ <Link href={`/admin?tab=posts&q=${encodeURIComponent(p.dorm_name)}`}>ซ่อน/ลบ</Link></div>}
      <div className="gal">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photos.slice(0, 3).map((ph) => <div className="photo" key={ph.path}><img src={photoUrl(ph.path)} alt="รูปห้อง" /></div>)}
      </div>
      <div className="det"><div>
        <div className="box">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
            <h1>{p.dorm_name}</h1>
            {!isOwner && <FavButton postId={p.id} liked={!!fav} uid={user?.id ?? null} label />}
          </div>
          <div style={{ fontSize: 16, fontWeight: 500, marginBottom: 4 }}>{KINDS[p.kind]} · {p.kind === 'rent' ? `${available.length} ห้องว่าง` : `ห้อง ${rooms[0]?.room_no}`}</div>
          <div className="loc" style={{ marginBottom: 8 }}>โซน{p.zone}, {AREAS[p.area].n}, มหาสารคาม{p.distance_text ? ` · ${p.distance_text}` : ''}</div>
          <a href={mapUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 14 }}>เปิดแผนที่</a>
          <div className="note" style={{ margin: '8px 0' }}>ผู้ลงประกาศ: <b style={{ color: 'var(--ink)' }}>{p.poster_name}</b></div>
          <div className="badges" style={{ padding: 0 }}>
            {p.kind === 'rent' && p.gender !== 'mixed' && <span className="pill">{GENDERS[p.gender]}</span>}
            <span className="vb">ยืนยันตัวตนผู้ลงประกาศแล้ว</span>
            {p.has_document && <span className="vb">{p.kind === 'resale' ? 'แนบสัญญาเช่าแล้ว' : 'ตรวจสอบที่พักแล้ว'}</span>}
          </div>
          {!isOwner && !isAdmin && <ReportPost postId={p.id} loggedIn={!!user} />}
        </div>

        {(p.description || p.amenities?.length > 0) && (
          <div className="box"><h2>รายละเอียดหอ</h2>
            {p.amenities?.length > 0 && <div className="amen-list">
              {p.amenities.map((k) => <span key={k} className="amen-chip">{amenityLabel(amenLabels, k)}</span>)}
            </div>}
            {p.description && <p className="desc">{p.description}</p>}
          </div>
        )}

        <div className="box"><h2>{p.kind === 'rent' ? 'เลือกห้อง' : 'รายละเอียดห้องและสัญญา'}</h2>
          <table className="rooms-t"><thead><tr><th>ห้อง</th><th>ชั้น</th><th>ประเภท</th><th>{p.kind === 'resale' ? 'มูลค่าสัญญา' : 'ค่าห้อง/เดือน'}</th><th>ประกัน</th><th>สถานะ</th></tr></thead>
            <tbody>{rooms.map((r) => {
              const lk = lockedSet.has(r.id); const me = mine.find((x) => x.room_id === r.id && ['stpay', 'open'].includes(x.status));
              return (
                <tr key={r.id} className={r.id === picked?.id ? 'on' : ''}>
                  <td><Link href={`/p/${p.id}?room=${r.id}`}><b>{r.room_no}</b></Link></td><td>{r.floor}</td><td>{r.is_air ? 'แอร์' : 'พัดลม'}</td>
                  <td>{baht(roomPrice(p, r))} บ.</td><td>{baht(r.deposit)} บ.</td>
                  <td>{r.status === 'rented' ? <span className="pill red">เต็ม</span>
                    : r.status === 'reserved' ? <span className="pill resv">ติดจอง{me?.status === 'open' ? ' (คุณจอง)' : ''}</span>
                    : me ? <span className="pill lockp">ล็อกไว้ให้คุณ รอชำระ</span>
                    : lk ? <span className="pill lockp">มีผู้สนใจกำลังจอง</span> : <span className="pill ok">ว่าง</span>}</td>
                </tr>);
            })}</tbody></table>
          <table className="kv" style={{ marginTop: 12 }}>
            <tbody>
              <tr><th>ค่าน้ำ</th><td>{p.water_rate} บาท/หน่วย</td></tr><tr><th>ค่าไฟ</th><td>{p.elec_rate} บาท/หน่วย</td></tr>
              {p.kind === 'resale' ? <tr><th>สัญญาสิ้นสุด</th><td>{p.contract_end?.slice(0, 7)}</td></tr> : <tr><th>ของแถมเมื่อจองผ่านเว็บ</th><td>{p.perk || '-'}</td></tr>}
            </tbody></table>
          {p.kind === 'resale' && <p className="note">การขายต่อสัญญาต้องได้รับความยินยอมจากหอพัก ผู้รับช่วงควรสอบถามหอพักก่อนชำระค่าสัญญา (ค่าจองคืนได้เต็มจำนวนถ้าไม่ได้ข้อสรุป)</p>}
        </div>

        <div className="box" id="reviews"><h2>รีวิวจากลูกค้า</h2>
          {stars ? (
            <div className="revsum">
              <div className="big"><b>{stars}</b><span className="stars">{'★'.repeat(Math.round(Number(stars)))}<span className="dim">{'★'.repeat(5 - Math.round(Number(stars)))}</span></span><span className="note" style={{ margin: 0 }}>{reviews.length} รีวิว</span></div>
              <div className="bars5">{dist.map((d) => (
                <div key={d.n}><span>{d.n} ★</span><i><em style={{ width: `${(d.c / reviews.length) * 100}%` }} /></i><span>{d.c}</span></div>
              ))}</div>
            </div>
          ) : <p className="note" style={{ marginTop: -6 }}>ยังไม่มีรีวิว ลูกค้าที่จองผ่านเว็บจะรีวิวได้</p>}
          <ReviewForm postId={p.id} loggedIn={!!user} isOwner={isOwner} customer={customer}
            mine={myReview ? { stars: myReview.stars, body: myReview.body, hidden: myReview.hidden } : null} />
          <div className="revlist">
            {reviews.filter((r) => r.id !== myReview?.id).map((r) => (
              <div className="rev" key={r.id}>
                <div className="rh"><span className="stars">{'★'.repeat(r.stars)}<span className="dim">{'★'.repeat(5 - r.stars)}</span></span>
                  <span className="vb">{r.author_label}</span><span className="note" style={{ margin: 0 }}>{fmtTime(r.created_at)}{r.updated_at && ' · แก้ไขแล้ว'}</span></div>
                <p>{r.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <aside className="side"><div className="box">
        {picked && <>
          <div className="price">{baht(roomPrice(p, picked))} <small>{p.kind === 'resale' ? 'บาท' : 'บาท/เดือน'}</small></div>
          <div className="note" style={{ margin: 0 }}>ห้อง {picked.room_no} · {picked.is_air ? 'แอร์' : 'พัดลม'} ชั้น {picked.floor} · ประกัน {baht(picked.deposit)} บาท</div>
          <RequestBox
            loggedIn={!!user} isOwner={isOwner} banned={!!profile?.banned_at} postId={p.id} roomId={picked.id} roomNo={picked.room_no} resale={p.kind === 'resale'}
            roomAvailable={picked.status === 'available' && p.status === 'active' && !p.admin_hidden} locked={lockedSet.has(picked.id)}
            roomStatus={picked.status} holdH={s.reserve_hold_h}
            myReq={myReq ?? null} activeCount={activeCount} maxReq={s.max_active_requests} againAt={againAt}
            fee={myReq?.student_fee ?? bookingFee(s, p, picked)} ratePct={pct(s.booking_rate)} payMin={s.booking_pay_min}
            uid={user?.id ?? null} pendingSlip={!!myReq && pendingSlip.has(myReq.id)}
            others={others.map((r) => ({ id: r.id, label: `ห้อง ${r.room_no} · ${r.is_air ? 'แอร์' : 'พัดลม'}`, price: roomPrice(p, r) }))}
          />
        </>}
      </div></aside></div>
    </div>
  );
}
