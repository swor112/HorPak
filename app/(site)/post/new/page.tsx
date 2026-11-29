'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { baht, errText, type Settings } from '@/lib/db';
import PostFields, { emptyPostFields, postFieldsMissing, postFieldsToRow } from '@/components/site/PostFields';
import RoomRows, { blankRoom, roomToRow, roomsMissing, type RoomIn } from '@/components/site/RoomRows';

const ext = (f: File) => (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');

/** ลงประกาศ: เจ้าของหอใส่ได้หลายห้องในโพสต์เดียว (แต่ละห้องตั้งราคาเอง) · ขายต่อสัญญา 1 ห้อง */
function PostForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const sb = useMemo(() => createClient(), []);
  const [uid, setUid] = useState<string | null>(null);
  const [vst, setVst] = useState<string | null>(null);
  const [banned, setBanned] = useState(false);
  const [s, setS] = useState<Settings | null>(null);
  const [kind, setKind] = useState<'rent' | 'resale' | null>(sp.get('kind') === 'resale' ? 'resale' : sp.get('kind') === 'rent' ? 'rent' : null);
  const [f, setF] = useState(emptyPostFields());
  const [end, setEnd] = useState('');
  const [consent, setConsent] = useState(false);
  const [rooms, setRooms] = useState<RoomIn[]>([blankRoom()]);
  const [photos, setPhotos] = useState<File[]>([]);
  const [real, setReal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return router.replace('/login?next=/post/new');
      setUid(user.id);
      const [{ data: p }, { data: st }] = await Promise.all([
        sb.from('profiles').select('verify_status,banned_at').eq('id', user.id).single(),
        sb.from('app_settings').select('*').single(),
      ]);
      setVst(p?.verify_status ?? 'none');
      setBanned(!!p?.banned_at);
      setS(st as Settings);
    })();
  }, [sb, router]);

  if (!uid || !vst || !s) return <div className="wrap form"><p className="note">กำลังโหลด...</p></div>;

  if (banned) return (
    <div className="wrap form"><h1>ลงประกาศ</h1>
      <div className="alert red"><b>บัญชีของคุณถูกระงับ</b> · ลงประกาศไม่ได้ · <Link href="/support">ติดต่อแอดมิน</Link></div></div>
  );

  if (!kind) return (
    <div className="wrap form">
      <div className="crumb">หน้าแรก › ลงประกาศ</div>
      <h1>ลงประกาศ</h1>
      <p className="note" style={{ marginBottom: 16 }}>ลงประกาศฟรี เลือกก่อนว่าคุณเป็นผู้ลงประกาศประเภทไหน</p>
      <div className="who">
        <button type="button" onClick={() => setKind('rent')}><b>ฉันเป็นเจ้าของหอพัก</b><span>ลงได้หลายห้องในโพสต์เดียว แต่ละห้องตั้งราคาเองได้</span><em>ค่าบริการ {s.seller_fee} บาท/{s.bill_days} วัน ครอบคลุมทุกโพสต์ · จ่ายเมื่อมีคนขอติดต่อ หรือจ่ายก่อนก็ได้</em></button>
        <button type="button" onClick={() => setKind('resale')}><b>ฉันจะปล่อยต่อสัญญา</b><span>ผู้เช่าที่ต้องย้ายออกก่อนครบสัญญา หาคนมารับช่วงสัญญาและเงินประกันต่อ</span><em>ค่าบริการ {Math.round(s.resale_rate * 100)}% ของเงินประกัน จ่ายเมื่อมีผู้สนใจขอติดต่อ</em></button>
      </div>
    </div>
  );

  if (vst !== 'approved') return (
    <div className="wrap form">
      <h1>ลงประกาศ</h1>
      {vst === 'pending'
        ? <div className="alert lock-a"><b>รอทีมงานตรวจสอบตัวตน</b> · ผ่านแล้วจึงลงประกาศได้ (ภายใน 24 ชม.)</div>
        : <div className="alert"><b>ต้องยืนยันตัวตน 1 ครั้งก่อนลงประกาศ</b><br /><Link className="btn" href={`/verify?kind=${kind}`} style={{ marginTop: 10, display: 'inline-flex' }}>ยืนยันตัวตน</Link></div>}
    </div>
  );

  const rs = kind === 'resale';
  const dep0 = Number(rooms[0]?.deposit) || 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const miss = [...postFieldsMissing(f), ...roomsMissing(rooms, rs)];
    if (rs && !end) miss.push('วันสิ้นสุดสัญญา');
    if (rs && !consent) miss.push('ความยินยอมจากหอพัก');
    if (!photos.length) miss.push('รูปห้อง');
    if (!real) miss.push('การยืนยันข้อมูล');
    if (miss.length) return setErr('กรุณากรอกให้ครบ: ' + miss.join(', '));

    setBusy(true);
    let postId: number | null = null;
    try {
      const { data: post, error } = await sb.from('posts').insert({
        owner_id: uid, kind, poster_name: '', ...postFieldsToRow(f, rs),
        contract_end: rs ? `${end}-01` : null, dorm_consent: rs ? consent : false,
      }).select('id').single();
      if (error) throw error;
      postId = post.id;
      const { error: e2 } = await sb.from('rooms').insert(rooms.map((r) => ({ post_id: post.id, ...roomToRow(r, rs) })));
      if (e2) throw e2;
      const t = Date.now();
      const paths: string[] = [];
      for (const [i, file] of photos.slice(0, 8).entries()) {
        const path = `${uid}/${post.id}-${t}-${i}.${ext(file)}`;
        const up = await sb.storage.from('room-photos').upload(path, file, { contentType: file.type });
        if (up.error) throw up.error;
        paths.push(path);
      }
      const { error: e3 } = await sb.from('post_photos').insert(paths.map((path, sort) => ({ post_id: post.id, path, sort })));
      if (e3) throw e3;
      router.push('/seller?posted=1');
      router.refresh();
    } catch (e) {
      // ลงไม่สำเร็จกลางทาง: ปิดโพสต์ที่สร้างค้างไว้ ไม่ให้โพสต์ครึ่งๆ กลางๆ ขึ้นเว็บ
      if (postId) await sb.rpc('close_post', { p_post_id: postId });
      setErr(errText(e));
      setBusy(false);
    }
  };

  return (
    <div className="wrap form">
      <div className="crumb">หน้าแรก › ลงประกาศ</div>
      <h1>ลงประกาศ{rs ? 'ขายต่อสัญญา' : 'หอพัก'}</h1>
      <div className="whobar"><span>ประเภท: {rs ? 'ปล่อยต่อสัญญา' : 'เจ้าของหอพัก'}</span><button type="button" className="btn sec" onClick={() => setKind(null)}>เปลี่ยนประเภท</button></div>
      <form onSubmit={submit} noValidate>
        <PostFields v={f} onChange={setF} rs={rs} />

        <div className="sec"><h3><span>3</span>{rs ? 'ห้องและสัญญา' : `ห้องในโพสต์นี้ (${rooms.length} ห้อง)`}</h3><div className="in">
          {!rs && <p className="note" style={{ marginTop: 0 }}>ใส่ได้หลายห้องในโพสต์เดียว แต่ละห้องตั้งราคาเองได้ · มีคนขอห้องไหน ล็อกเฉพาะห้องนั้น ห้องอื่นยังขอได้</p>}
          <RoomRows rooms={rooms} onChange={setRooms} rs={rs} />
          {rs && <>
            <div className="fee">ค่าบริการ <b>{baht(Math.round(dep0 * s.resale_rate))} บาท</b> ({Math.round(s.resale_rate * 100)}% ของเงินประกัน {baht(dep0)} บาท) · ชำระครั้งเดียว เมื่อมีผู้สนใจขอติดต่อ</div>
            <label htmlFor="pend" style={{ marginTop: 10 }}>สัญญาสิ้นสุด <em>*</em></label><input id="pend" type="month" value={end} onChange={(e) => setEnd(e.target.value)} />
            <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> หอพักยินยอมให้โอนสัญญาให้ผู้เช่าคนใหม่แล้ว</label>
          </>}
        </div></div>

        <div className="sec"><h3><span>4</span>รูปภาพ</h3><div className="in">
          <label htmlFor="pphotos">รูปห้องจริง (สูงสุด 8 รูป) <em>*</em></label>
          <input id="pphotos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])].slice(0, 8))} />
          <p className="note">เลือกแล้ว {photos.length} รูป · รูปแรกจะเป็นรูปหน้าปก · ห้ามมีเบอร์โทรหรือ QR ติดต่อในรูป</p>
          <label className="chk"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} /> ข้าพเจ้ายืนยันว่ารูปและข้อมูลเป็นของห้องนี้จริง ไม่มีช่องทางติดต่อแอบแฝง หากฝ่าฝืน บัญชีจะถูกระงับถาวร</label>
        </div></div>

        {!rs && <p className="note">ลงประกาศฟรี · ค่าบริการ {s.seller_fee} บาท/{s.bill_days} วัน จ่ายเมื่อมีคนขอติดต่อ (ภายใน {s.owner_window_h} ชม.) หรือจ่ายล่วงหน้าในหน้าจัดการประกาศ</p>}
        {err && <div className="alert red">{err}</div>}
        <button className="btn" disabled={busy} style={{ width: '100%' }}>{busy ? 'กำลังลงประกาศ...' : 'ลงประกาศ'}</button>
      </form>
    </div>
  );
}

export default function NewPostPage() {
  return <Suspense><PostForm /></Suspense>;
}
