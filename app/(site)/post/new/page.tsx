'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { AREAS, type AreaKey } from '@/lib/config';
import { baht, errText, type Settings } from '@/lib/db';

type RoomIn = { room_no: string; floor: string; is_air: boolean; month_price: string; term_price: string; deposit: string; extra_cost: string; ask_price: string };
const blankRoom = (): RoomIn => ({ room_no: '', floor: '1', is_air: true, month_price: '', term_price: '', deposit: '', extra_cost: '', ask_price: '' });
const num = (s: string) => (s.trim() === '' ? null : Number(s));
const ext = (f: File) => (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');

/** ลงประกาศ: เจ้าของหอใส่ได้หลายห้องในโพสต์เดียว (แต่ละห้องตั้งราคาเอง) · ขายต่อสัญญา 1 ห้อง */
function PostForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const sb = useMemo(() => createClient(), []);
  const [uid, setUid] = useState<string | null>(null);
  const [vst, setVst] = useState<string | null>(null);
  const [s, setS] = useState<Settings | null>(null);
  const [kind, setKind] = useState<'rent' | 'resale' | null>(sp.get('kind') === 'resale' ? 'resale' : sp.get('kind') === 'rent' ? 'rent' : null);
  const [area, setArea] = useState<AreaKey>('mu');
  const [zone, setZone] = useState<string>(AREAS.mu.z[0]);
  const [dorm, setDorm] = useState('');
  const [mapUrl, setMapUrl] = useState('');
  const [dist, setDist] = useState('');
  const [water, setWater] = useState('');
  const [elec, setElec] = useState('');
  const [perk, setPerk] = useState('');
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
        sb.from('profiles').select('verify_status').eq('id', user.id).single(),
        sb.from('app_settings').select('*').single(),
      ]);
      setVst(p?.verify_status ?? 'none');
      setS(st as Settings);
    })();
  }, [sb, router]);

  if (!uid || !vst || !s) return <div className="wrap form"><p className="note">กำลังโหลด...</p></div>;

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
  const setRoom = (i: number, k: keyof RoomIn, v: string | boolean) => setRooms(rooms.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const dep0 = Number(rooms[0]?.deposit) || 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const miss: string[] = [];
    if (!dorm.trim()) miss.push('ชื่อหอพัก');
    if (water === '' || elec === '') miss.push('ค่าน้ำ/ค่าไฟ');
    rooms.forEach((r, i) => {
      if (!r.room_no.trim() || !r.month_price || r.deposit === '') miss.push(`ห้องที่ ${i + 1} (เลขห้อง/ค่าห้อง/ค่าประกัน)`);
      if (rs && !r.ask_price) miss.push('ราคาขายต่อสัญญา');
      if (rs && !(Number(r.deposit) > 0)) miss.push('เงินประกันต้องมากกว่า 0');
    });
    if (new Set(rooms.map((r) => r.room_no.trim())).size !== rooms.length) miss.push('เลขห้องห้ามซ้ำ');
    if (rs && !end) miss.push('วันสิ้นสุดสัญญา');
    if (rs && !consent) miss.push('ความยินยอมจากหอพัก');
    if (!photos.length) miss.push('รูปห้อง');
    if (!real) miss.push('การยืนยันข้อมูล');
    if (miss.length) return setErr('กรุณากรอกให้ครบ: ' + miss.join(', '));

    setBusy(true);
    try {
      const { data: post, error } = await sb.from('posts').insert({
        owner_id: uid, kind, area, zone, dorm_name: dorm.trim(), poster_name: '',
        map_url: /^https?:\/\//.test(mapUrl) ? mapUrl : null, distance_text: dist.trim() || null,
        water_rate: Number(water), elec_rate: Number(elec), perk: rs ? null : perk.trim() || null,
        contract_end: rs ? `${end}-01` : null, dorm_consent: rs ? consent : false,
      }).select('id').single();
      if (error) throw error;
      const { error: e2 } = await sb.from('rooms').insert(rooms.map((r) => ({
        post_id: post.id, room_no: r.room_no.trim(), floor: Number(r.floor), is_air: r.is_air,
        month_price: Number(r.month_price), term_price: rs ? null : num(r.term_price), deposit: Number(r.deposit),
        extra_cost: rs ? 0 : num(r.extra_cost) ?? 0, ask_price: rs ? num(r.ask_price) : null,
      })));
      if (e2) throw e2;
      const t = Date.now();
      const paths: string[] = [];
      for (const [i, f] of photos.slice(0, 8).entries()) {
        const path = `${uid}/${post.id}-${t}-${i}.${ext(f)}`;
        const up = await sb.storage.from('room-photos').upload(path, f, { contentType: f.type });
        if (up.error) throw up.error;
        paths.push(path);
      }
      const { error: e3 } = await sb.from('post_photos').insert(paths.map((path, sort) => ({ post_id: post.id, path, sort })));
      if (e3) throw e3;
      router.push('/seller?posted=1');
      router.refresh();
    } catch (e) {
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
        <div className="sec"><h3><span>1</span>ที่ตั้ง</h3><div className="in">
          <div className="grid2">
            <div><label htmlFor="parea">เขต <em>*</em></label>
              <select id="parea" value={area} onChange={(e) => { const a = e.target.value as AreaKey; setArea(a); setZone(AREAS[a].z[0]); }}>
                {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{a.n}</option>)}
              </select></div>
            <div><label htmlFor="pzone">โซน <em>*</em></label>
              <select id="pzone" value={zone} onChange={(e) => setZone(e.target.value)}>{AREAS[area].z.map((z) => <option key={z}>{z}</option>)}</select></div>
            <div><label htmlFor="pname">{rs ? 'ชื่อหอพักที่เช่าอยู่' : 'ชื่อหอพัก'} <em>*</em></label><input id="pname" value={dorm} onChange={(e) => setDorm(e.target.value)} placeholder="ชื่อหอตามป้าย" /></div>
            <div><label htmlFor="pmap">ลิงก์หมุด Google Maps</label><input id="pmap" type="url" value={mapUrl} onChange={(e) => setMapUrl(e.target.value)} placeholder="https://maps.app.goo.gl/..." /></div>
          </div>
          <label htmlFor="pdist">ระยะทางโดยประมาณ</label><input id="pdist" value={dist} onChange={(e) => setDist(e.target.value)} placeholder="เช่น ห่าง มมส ประมาณ 1 กม." />
          <div className="grid2" style={{ marginTop: 10 }}>
            <div><label htmlFor="pwater">ค่าน้ำต่อหน่วย (บาท) <em>*</em></label><input id="pwater" type="number" inputMode="decimal" value={water} onChange={(e) => setWater(e.target.value)} /></div>
            <div><label htmlFor="pelec">ค่าไฟต่อหน่วย (บาท) <em>*</em></label><input id="pelec" type="number" inputMode="decimal" value={elec} onChange={(e) => setElec(e.target.value)} /></div>
          </div>
        </div></div>

        <div className="sec"><h3><span>2</span>{rs ? 'ห้องและสัญญา' : `ห้องในโพสต์นี้ (${rooms.length} ห้อง)`}</h3><div className="in">
          {!rs && <p className="note" style={{ marginTop: 0 }}>ใส่ได้หลายห้องในโพสต์เดียว แต่ละห้องตั้งราคาเองได้ · มีคนขอห้องไหน ล็อกเฉพาะห้องนั้น ห้องอื่นยังขอได้</p>}
          {rooms.map((r, i) => (
            <div className="roomrow" key={i}>
              <div><label>เลขห้อง <em>*</em></label><input value={r.room_no} onChange={(e) => setRoom(i, 'room_no', e.target.value)} placeholder="เช่น 204" /></div>
              <div><label>ชั้น</label><select value={r.floor} onChange={(e) => setRoom(i, 'floor', e.target.value)}>{Array.from({ length: 10 }, (_, k) => <option key={k + 1}>{k + 1}</option>)}</select></div>
              <div><label>ประเภท</label><select value={r.is_air ? 'air' : 'fan'} onChange={(e) => setRoom(i, 'is_air', e.target.value === 'air')}><option value="air">แอร์</option><option value="fan">พัดลม</option></select></div>
              <div><label>ค่าห้อง/เดือน <em>*</em></label><input type="number" inputMode="numeric" value={r.month_price} onChange={(e) => setRoom(i, 'month_price', e.target.value)} /></div>
              <div><label>{rs ? 'เงินประกันที่ได้ต่อ' : 'ค่าประกัน'} <em>*</em></label><input type="number" inputMode="numeric" value={r.deposit} onChange={(e) => setRoom(i, 'deposit', e.target.value)} /></div>
              {rs
                ? <div><label>ราคาขายต่อ <em>*</em></label><input type="number" inputMode="numeric" value={r.ask_price} onChange={(e) => setRoom(i, 'ask_price', e.target.value)} /></div>
                : <div><label>ค่าห้อง/เทอม</label><input type="number" inputMode="numeric" value={r.term_price} onChange={(e) => setRoom(i, 'term_price', e.target.value)} placeholder="ถ้ามี" /></div>}
              {!rs && rooms.length > 1 ? <button type="button" className="btn sec" onClick={() => setRooms(rooms.filter((_, j) => j !== i))}>ลบ</button> : <span />}
            </div>
          ))}
          {!rs && <button type="button" className="btn sec" style={{ marginTop: 10 }} onClick={() => setRooms([...rooms, { ...rooms[rooms.length - 1], room_no: '' }])}>+ เพิ่มห้อง</button>}
          {rs && <>
            <div className="fee">ค่าบริการ <b>{baht(Math.round(dep0 * s.resale_rate))} บาท</b> ({Math.round(s.resale_rate * 100)}% ของเงินประกัน {baht(dep0)} บาท) · ชำระครั้งเดียว เมื่อมีผู้สนใจขอติดต่อ</div>
            <label htmlFor="pend" style={{ marginTop: 10 }}>สัญญาสิ้นสุด <em>*</em></label><input id="pend" type="month" value={end} onChange={(e) => setEnd(e.target.value)} />
            <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> หอพักยินยอมให้โอนสัญญาให้ผู้เช่าคนใหม่แล้ว</label>
          </>}
          {!rs && <><label htmlFor="pperk" style={{ marginTop: 10 }}>ของแถมสำหรับคนที่จองผ่านเว็บ</label><input id="pperk" value={perk} onChange={(e) => setPerk(e.target.value)} placeholder="เช่น ซักผ้าฟรี 2 ครั้ง" /></>}
        </div></div>

        <div className="sec"><h3><span>3</span>รูปภาพ</h3><div className="in">
          <label htmlFor="pphotos">รูปห้องจริง (สูงสุด 8 รูป) <em>*</em></label>
          <input id="pphotos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])].slice(0, 8))} />
          <p className="note">เลือกแล้ว {photos.length} รูป · รูปแรกจะเป็นรูปหน้าปก</p>
          <label className="chk"><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} /> ข้าพเจ้ายืนยันว่ารูปและข้อมูลเป็นของห้องนี้จริง หากพบข้อมูลเท็จ บัญชีจะถูกระงับถาวร</label>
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
