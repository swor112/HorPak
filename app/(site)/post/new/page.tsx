'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { currentUser } from '@/lib/supabase/current-user';
import { refreshListings } from '@/lib/refresh-cache';
import { baht, errText, must, pct, type Settings } from '@/lib/db';
import PostFields, { emptyPostFields, amenitiesLeft, postFieldsMissing, postFieldsToRow, scrollToMissingAmenity } from '@/components/site/PostFields';
import type { Amenity } from '@/lib/amenities';
import RoomRows, { blankRoom, roomToRow, roomsMissing, type RoomIn } from '@/components/site/RoomRows';
import ConfirmNotice from '@/components/site/ConfirmNotice';
import NoContactNotice from '@/components/site/NoContactNotice';
import { useT } from '@/components/site/LangProvider';
import { Loading, useFirstLoad } from '@/components/site/FirstLoad';
import { cleanRoomPhotos } from '@/lib/image';
import { DEFAULT_CATEGORIES, catName, catOf, openPartnerServices, type ServiceCategory } from '@/lib/services';

/** ลงประกาศ: เจ้าของหอใส่ได้หลายห้องในโพสต์เดียว (แต่ละห้องตั้งราคาเอง) · ขายต่อสัญญา 1 ห้อง */
function PostForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const sb = useMemo(() => createClient(), []);
  const { lang, t: tx } = useT();
  const [uid, setUid] = useState<string | null>(null);
  const [vst, setVst] = useState<string | null>(null);
  const [banned, setBanned] = useState(false);
  const [s, setS] = useState<Settings | null>(null);
  const [cats, setCats] = useState<ServiceCategory[]>(DEFAULT_CATEGORIES);
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [kind, setKind] = useState<'rent' | 'house' | 'resale' | null>(sp.get('kind') === 'resale' ? 'resale' : sp.get('kind') === 'rent' ? 'rent' : sp.get('kind') === 'house' ? 'house' : null);
  const [f, setF] = useState(emptyPostFields());
  const [end, setEnd] = useState('');
  const [consent, setConsent] = useState(false);
  const [rooms, setRooms] = useState<RoomIn[]>([blankRoom()]);
  const [photos, setPhotos] = useState<File[]>([]);
  const [real, setReal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [tried, setTried] = useState(false);

  const first = useFirstLoad(async () => {
    const user = await currentUser(sb);
    // ยังไม่มีบัญชี: พาไปสมัครแบบคนขาย (ถ้ารู้ประเภทแล้วเลือกให้เลย)
    if (!user) { const k = sp.get('kind'); return router.replace(`/login?next=/post/new${k === 'resale' ? '&type=resale' : k === 'rent' || k === 'house' ? '&type=owner' : ''}`); }
    const [p, st, am, { data: sc }] = await Promise.all([
      sb.from('profiles').select('verify_status,banned_at').eq('id', user.id).single(),
      sb.from('app_settings').select('*').single(),
      sb.from('amenities').select('key,label').eq('active', true).order('sort').order('key'),
      sb.from('service_categories').select('key,th,en,sub_th,sub_en,icon,photo_path,price_from,sort,active').eq('active', true).order('sort'),
    ]);
    const me = must(p);
    setS(must(st) as Settings);
    setAmenities((must(am) as Amenity[] | null) ?? []);
    setVst(me?.verify_status ?? 'none');
    setBanned(!!me?.banned_at);
    if (sc?.length) setCats(sc as ServiceCategory[]);
    setUid(user.id);
  }, [sb, router, sp]);

  if (!uid || !vst || !s) return <Loading {...first} />;

  if (banned) return (
    <div className="wrap form"><h1>{tx('ลงประกาศ', 'Post a listing')}</h1>
      <div className="alert red"><b>{tx('บัญชีถูกระงับ', 'Account suspended')}</b> {tx('ลงประกาศไม่ได้', 'cannot post')} <Link href="/support">{tx('คุยกับทีมงาน', 'Talk to our team')}</Link></div></div>
  );

  const partnerSvc = openPartnerServices(s, cats);

  if (!kind) return (
    <div className="wrap form">
      <h1>{tx('ลงประกาศ', 'Post a listing')}</h1>
      <p className="note" style={{ marginBottom: 16 }}>{tx('ลงฟรี ไม่มีค่าบริการ เลือกก่อนว่าจะลงแบบไหน', 'Free, no fees. First choose the listing type.')}</p>
      <div className="who">
        <button type="button" onClick={() => setKind('rent')}><b>{tx('เจ้าของหอ', 'Dorm owner')}</b><em>{tx(`ลงฟรี · ผู้จองชำระค่าจอง ${pct(s.booking_rate)}% ของค่าประกันผ่านเว็บ แล้วห้องขึ้นติดจอง ทั้งสองฝ่ายเห็นเบอร์และ LINE ของกัน`, `Free · bookers pay a ${pct(s.booking_rate)}% fee of the deposit online, the room shows reserved, and you both see each other's phone and LINE`)}</em></button>
        <button type="button" onClick={() => setKind('house')}><b>{tx('เจ้าของบ้านเช่า', 'House owner')}</b><em>{tx(`ลงฟรี · บ้านเดี่ยว ทาวน์โฮม ห้องแถว · ผู้จองชำระค่าจอง ${pct(s.booking_rate)}% ของเงินประกัน ผ่านเว็บ`, `Free · detached houses, townhouses, shophouses · bookers pay a ${pct(s.booking_rate)}% fee of the deposit online`)}</em></button>
        <button type="button" onClick={() => setKind('resale')}><b>{tx('ขายต่อสัญญา', 'Lease resale')}</b><em>{tx(`ลงฟรี · ผู้รับช่วงชำระค่าจอง ${pct(s.booking_rate)}% ของมูลค่าสัญญาผ่านเว็บ`, `Free · the taker pays a ${pct(s.booking_rate)}% fee of the lease price online`)}</em></button>
        {partnerSvc.length > 0 && (
          <Link href="/services/join"><b>{tx('บริการเสริม', 'Extra services')}</b><em>{tx(`สมัครฟรี ไม่มีค่าบริการ · ${partnerSvc.map((k) => catName(catOf(cats, k), 'th', k)).join(' ')} · ยืนยันตัวตนก่อนแสดงบนเว็บ`, `Free, no fees · ${partnerSvc.map((k) => catName(catOf(cats, k), 'en', k)).join(', ')} · verify your identity before going live`)}</em></Link>
        )}
      </div>
    </div>
  );

  if (vst !== 'approved') return (
    <div className="wrap form">
      <h1>{tx('ลงประกาศ', 'Post a listing')}</h1>
      {vst === 'pending'
        ? <div className="alert lock-a"><b>{tx('ทีมงานกำลังตรวจตัวตน', 'Our team is reviewing your identity')}</b> {tx('ปกติไม่เกิน 24 ชม. ผ่านแล้วลงประกาศได้เลย', 'usually within 24 hours. You can post once approved.')}</div>
        : <div className="alert"><b>{tx('ก่อนลงประกาศครั้งแรก ต้องยืนยันตัวตนก่อน', 'Verify your identity before your first listing')}</b> {tx('ทำครั้งเดียว', '(one time only)')}<br /><Link className="btn" href={`/verify?kind=${kind}`} style={{ marginTop: 10, display: 'inline-flex' }}>{tx('ยืนยันตัวตน', 'Verify identity')}</Link></div>}
    </div>
  );

  const rs = kind === 'resale';
  const ask0 = Number(rooms[0]?.ask_price) || 0;
  // หอ/บ้านเช่า: ฐานค่าจอง = เงินประกัน (ตรงกับ bookingBase ใน lib/db.ts)
  const dep0 = Number(rooms[0]?.deposit) || 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const miss = [...postFieldsMissing(f, lang, amenities), ...roomsMissing(rooms, rs, lang, kind === 'house')];
    if (rs && !end) miss.push(tx('วันสิ้นสุดสัญญา', 'lease end date'));
    if (rs && !consent) miss.push(tx('ความยินยอมจากหอพัก', 'dorm consent'));
    if (!photos.length) miss.push(tx('รูปห้อง', 'room photos'));
    if (!real) miss.push(tx('การยืนยันข้อมูล', 'confirmation that the info is real'));
    setTried(true);
    // ขาดแค่สิ่งอำนวยความสะดวก: พาไปที่ข้อนั้นเลย
    if (miss.length === 1 && amenitiesLeft(f, amenities).length) scrollToMissingAmenity();
    if (miss.length) return setErr(tx('ยังขาด: ', 'Missing: ') + miss.join(', '));

    setBusy(true);
    let postId: number | null = null;
    const paths: string[] = [];
    // ตรวจว่าเป็นรูปจริงและวาดใหม่ก่อนสร้างโพสต์ ไฟล์ไม่ผ่านจะไม่มีโพสต์ค้าง
    let clean: File[];
    try { clean = await cleanRoomPhotos(photos.slice(0, 8), lang); } catch (e) { setBusy(false); return setErr(errText(e, lang)); }
    try {
      const { data: post, error } = await sb.from('posts').insert({
        owner_id: uid, kind, poster_name: '', ...postFieldsToRow(f, rs),
        contract_end: rs ? `${end}-01` : null, dorm_consent: rs ? consent : false,
      }).select('id').single();
      if (error) throw error;
      postId = post.id;
      const { error: e2 } = await sb.from('rooms').insert(rooms.map((r) => ({ post_id: post.id, ...roomToRow(r, rs, kind === 'house') })));
      if (e2) throw e2;
      const t = Date.now();
      for (const [i, file] of clean.entries()) {
        const path = `${uid}/${post.id}-${t}-${i}.jpg`;
        const up = await sb.storage.from('room-photos').upload(path, file, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        paths.push(path);
      }
      const { error: e3 } = await sb.from('post_photos').insert(paths.map((path, sort) => ({ post_id: post.id, path, sort })));
      if (e3) throw e3;
      await refreshListings().catch(() => {}); router.push('/seller?posted=1');
      router.refresh();
    } catch (e) {
      // ลงไม่สำเร็จกลางทาง: ปิดโพสต์ที่สร้างค้างไว้ ไม่ให้โพสต์ครึ่งๆ กลางๆ ขึ้นเว็บ และลบรูปที่อัปโหลดไปแล้ว
      if (postId) await sb.rpc('close_post', { p_post_id: postId });
      if (paths.length) await sb.storage.from('room-photos').remove(paths);
      setErr(errText(e, lang));
      setBusy(false);
    }
  };

  return (
    <div className="wrap form">
      <h1>{rs ? tx('ลงประกาศขายต่อสัญญา', 'Post a lease resale') : kind === 'house' ? tx('ลงประกาศบ้านเช่า', 'Post a house for rent') : tx('ลงประกาศหอพัก', 'Post a dorm')}</h1>
      <p className="note" style={{ marginBottom: 14 }}>{tx('เลือกผิดแบบ?', 'Wrong type?')} <button type="button" className="linkbtn" onClick={() => setKind(null)}>{tx('เปลี่ยน', 'Change')}</button></p>
      <form onSubmit={submit} noValidate>
        <PostFields v={f} onChange={setF} rs={rs} house={kind === 'house'} amenities={amenities} showMissing={tried} />

        <div className="sec"><h3><span>3</span>{rs ? tx('ห้องและสัญญา', 'Room & lease') : tx(`ห้อง (${rooms.length})`, `Rooms (${rooms.length})`)}</h3><div className="in">
          {!rs && <p className="note" style={{ marginTop: 0 }}>{tx('มีคนจองห้องไหน ระบบกันไว้เฉพาะห้องนั้น ห้องอื่นยังจองได้ตามปกติ', 'When a room is booked, only that room is held; the others stay bookable.')}</p>}
          <RoomRows rooms={rooms} onChange={setRooms} rs={rs} house={kind === 'house'} />
          {!rs && <div className="fee">{tx(`คุณไม่ต้องจ่ายค่าบริการ · ผู้จองชำระค่าจอง ${pct(s.booking_rate)}% ของเงินประกัน ผ่านเว็บ`, `You pay no fee · the booker pays a ${pct(s.booking_rate)}% booking fee of the deposit online`)}{dep0 > 0 && <> {kind === 'house' ? tx('เช่น หลังแรก', 'e.g. first house') : tx('เช่น ห้องแรก', 'e.g. first room')} = <b>{tx(`${baht(Math.max(Math.round(dep0 * s.booking_rate), 1))} บาท`, `฿${baht(Math.max(Math.round(dep0 * s.booking_rate), 1))}`)}</b></>}</div>}
          {rs && <>
            <div className="fee">{tx(`คุณไม่ต้องจ่ายค่าบริการ · ผู้รับช่วงชำระค่าจอง ${pct(s.booking_rate)}% ของมูลค่าสัญญา`, `You pay no fee · the taker pays a ${pct(s.booking_rate)}% booking fee of the lease price`)}{ask0 > 0 && <> = <b>{tx(`${baht(Math.max(Math.round(ask0 * s.booking_rate), 1))} บาท`, `฿${baht(Math.max(Math.round(ask0 * s.booking_rate), 1))}`)}</b></>} {tx('ผ่านเว็บ และใช้ยอดนี้ลดค่าสัญญาได้', 'online, deducted from the lease price')}</div>
            <label htmlFor="pend" style={{ marginTop: 10 }}>{tx('สัญญาสิ้นสุด', 'Lease ends')} <em>*</em></label><input id="pend" type="month" value={end} onChange={(e) => setEnd(e.target.value)} />
            <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {tx('หอพักยินยอมให้โอนสัญญาให้ผู้เช่าคนใหม่แล้ว', 'The dorm agreed to transfer the lease to a new tenant')}</label>
          </>}
        </div></div>

        <div className="sec"><h3><span>4</span>{tx('รูปภาพ', 'Photos')}</h3><div className="in">
          <label htmlFor="pphotos">{tx('รูปห้องจริง (สูงสุด 8 รูป)', 'Real room photos (up to 8)')} <em>*</em></label>
          <input id="pphotos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])].slice(0, 8))} />
          <p className="note">{tx(`เลือกแล้ว ${photos.length} รูป รูปแรกเป็นรูปปก ในรูปห้ามมีเบอร์โทรหรือ QR`, `${photos.length} selected. The first is the cover. No phone numbers or QR codes in photos.`)}</p>
          <label className="chk"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} /> {tx('รูปและข้อมูลเป็นของห้องนี้จริง ไม่มีช่องทางติดต่อแฝงไว้ (ถ้าฝ่าฝืน บัญชีจะถูกระงับ)', 'These photos and details are really of this room, with no hidden contact info (violations get the account suspended)')}</label>
        </div></div>

        <ConfirmNotice days={s.status_confirm_days} lang={lang} />
        <NoContactNotice holdH={s.reserve_hold_h} lang={lang} />
        {err && <div className="alert red">{err}</div>}
        <button className="btn" disabled={busy} style={{ width: '100%' }}>{busy ? tx('กำลังลงประกาศ...', 'Posting...') : tx('ลงประกาศ', 'Post listing')}</button>
      </form>
    </div>
  );
}

export default function NewPostPage() {
  return <Suspense><PostForm /></Suspense>;
}
