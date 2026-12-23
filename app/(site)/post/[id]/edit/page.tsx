'use client';

import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshListings } from '@/lib/refresh-cache';
import { errText, photoUrl, type Post } from '@/lib/db';
import type { AreaKey } from '@/lib/config';
import type { Gender } from '@/lib/amenities';
import PostFields, { postFieldsMissing, postFieldsToRow, type PostFieldsValue } from '@/components/site/PostFields';
import type { Amenity } from '@/lib/amenities';
import RoomRows, { roomToRow, roomsMissing, type RoomIn } from '@/components/site/RoomRows';
import ConfirmNotice from '@/components/site/ConfirmNotice';
import NoContactNotice from '@/components/site/NoContactNotice';
import { useT } from '@/components/site/LangProvider';
import { cleanRoomPhotos } from '@/lib/image';

const MAX_PHOTOS = 8;

/** แก้ไขประกาศ: รายละเอียด สิ่งอำนวยความสะดวก ราคา (ถ้าไม่มีผู้สนใจค้าง) เพิ่มห้อง เพิ่ม/ลบรูป */
export default function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const postId = Number(id);
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t: tx } = useT();
  const [uid, setUid] = useState<string | null>(null);
  const [post, setPost] = useState<Post | null>(null);
  const [f, setF] = useState<PostFieldsValue | null>(null);
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [rooms, setRooms] = useState<RoomIn[]>([]);
  const [photos, setPhotos] = useState<{ path: string; sort: number }[]>([]);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [confirmDays, setConfirmDays] = useState<number | undefined>(undefined);
  const [holdH, setHoldH] = useState<number | undefined>(undefined);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return router.replace(`/login?next=/post/${postId}/edit`);
      setUid(user.id);
      const { data } = await sb.from('posts')
        .select('*,rooms(id,post_id,room_no,floor,is_air,month_price,term_price,deposit,extra_cost,ask_price,status,bedrooms),post_photos(path,sort)')
        .eq('id', postId).maybeSingle();
      const { data: admin } = await sb.rpc('is_admin');
      const { data: am } = await sb.from('amenities').select('key,label').eq('active', true).order('sort').order('key');
      setAmenities((am as Amenity[] | null) ?? []);
      const { data: st } = await sb.from('app_settings').select('status_confirm_days,reserve_hold_h').maybeSingle();
      if (st) setHoldH(Number(st.reserve_hold_h) || undefined);
      setConfirmDays((st as { status_confirm_days?: number } | null)?.status_confirm_days);
      // เจ้าของแก้ได้ · แอดมิน (ยืนยัน 2 ชั้นแล้ว) แก้ได้ทุกโพสต์ · ฐานข้อมูลตรวจสิทธิ์ซ้ำตอนบันทึก
      if (!data || (data.owner_id !== user.id && !admin)) return setNotFound(true);
      setIsAdmin(!!admin && data.owner_id !== user.id);
      const p = data as unknown as Post;
      const roomIds = p.rooms.map((r) => r.id);
      const { data: reqs } = roomIds.length
        ? await sb.from('requests').select('room_id,status').in('room_id', roomIds).in('status', ['stpay', 'open'])
        : { data: [] };
      const locked = new Set((reqs ?? []).map((r) => r.room_id));
      setPost(p);
      setF({
        area: p.area as AreaKey, zone: p.zone, dorm: p.dorm_name, mapUrl: p.map_url ?? '', dist: p.distance_text ?? '',
        water: String(p.water_rate), elec: String(p.elec_rate), perk: p.perk ?? '', gender: (p.gender ?? 'mixed') as Gender,
        amenities: p.amenities ?? [], amenitiesNo: p.amenities_no ?? [], description: p.description ?? '',
      });
      setRooms([...p.rooms].sort((a, b) => a.room_no.localeCompare(b.room_no, 'th', { numeric: true })).map((r) => ({
        id: r.id, locked: locked.has(r.id),
        room_no: r.room_no, floor: String(r.floor), is_air: r.is_air, month_price: String(r.month_price),
        term_price: r.term_price ? String(r.term_price) : '', deposit: String(r.deposit), ask_price: r.ask_price ? String(r.ask_price) : '',
        bedrooms: r.bedrooms ? String(r.bedrooms) : '',
      })));
      setPhotos([...p.post_photos].sort((a, b) => a.sort - b.sort));
    })();
  }, [sb, router, postId]);

  if (notFound) return <div className="wrap form"><div className="alert red">{tx('ไม่พบประกาศนี้ หรือคุณไม่ใช่เจ้าของประกาศ', 'Listing not found, or you are not its owner')}</div><Link href="/seller">{tx('กลับไปประกาศของฉัน', 'Back to my listings')}</Link></div>;
  if (!post || !f || !uid) return <div className="wrap form"><p className="note">{tx('กำลังโหลด...', 'Loading...')}</p></div>;
  const rs = post.kind === 'resale';

  const removePhoto = async (path: string) => {
    if (photos.length + newPhotos.length <= 1) return setErr(tx('ต้องมีรูปอย่างน้อย 1 รูป', 'At least 1 photo is required'));
    if (!window.confirm(tx('ลบรูปนี้?', 'Delete this photo?'))) return;
    const { error } = await sb.from('post_photos').delete().eq('post_id', postId).eq('path', path);
    if (error) return setErr(errText(error, lang));
    await sb.storage.from('room-photos').remove([path]);
    setPhotos(photos.filter((p) => p.path !== path));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const miss = [...postFieldsMissing(f, lang), ...roomsMissing(rooms, rs, lang, post.kind === 'house')];
    if (photos.length + newPhotos.length === 0) miss.push(tx('รูปห้องอย่างน้อย 1 รูป', 'at least 1 room photo'));
    if (miss.length) return setErr(tx('ยังขาด: ', 'Missing: ') + miss.join(', '));
    setBusy(true);
    // ตรวจว่าเป็นรูปจริงและวาดใหม่ก่อนบันทึกอะไร
    let clean: File[];
    try { clean = await cleanRoomPhotos(newPhotos, lang); } catch (e) { setBusy(false); return setErr(errText(e, lang)); }
    try {
      const { error } = await sb.from('posts').update(postFieldsToRow(f, rs)).eq('id', postId);
      if (error) throw error;
      const orig = new Map(post.rooms.map((r) => [r.id, r]));
      for (const r of rooms) {
        const row = roomToRow(r, rs, post.kind === 'house');
        if (r.id) {
          const o = orig.get(r.id)!;
          const patch: Record<string, unknown> = {};
          if (row.floor !== o.floor) patch.floor = row.floor;
          if (row.is_air !== o.is_air) patch.is_air = row.is_air;
          // จำนวนห้องนอนไม่ใช่ราคา แก้ได้แม้ห้องมีผู้จอง
          if ((row.bedrooms ?? null) !== (o.bedrooms ?? null)) patch.bedrooms = row.bedrooms;
          if (!r.locked) {
            if (row.month_price !== o.month_price) patch.month_price = row.month_price;
            if (row.deposit !== o.deposit) patch.deposit = row.deposit;
            if ((row.term_price ?? null) !== (o.term_price ?? null)) patch.term_price = row.term_price;
            if ((row.ask_price ?? null) !== (o.ask_price ?? null)) patch.ask_price = row.ask_price;
          }
          if (Object.keys(patch).length) {
            const { error: re } = await sb.from('rooms').update(patch).eq('id', r.id);
            if (re) throw re;
          }
        } else {
          const { error: ie } = await sb.from('rooms').insert({ post_id: postId, ...row });
          if (ie) throw ie;
        }
      }
      if (newPhotos.length) {
        const t = Date.now();
        const start = photos.reduce((m, p) => Math.max(m, p.sort + 1), 0);
        const rows: { post_id: number; path: string; sort: number }[] = [];
        for (const [i, file] of clean.entries()) {
          const path = `${uid}/${postId}-${t}-${i}.jpg`;
          const up = await sb.storage.from('room-photos').upload(path, file, { contentType: 'image/jpeg' });
          if (up.error) throw up.error;
          rows.push({ post_id: postId, path, sort: start + i });
        }
        const { error: pe } = await sb.from('post_photos').insert(rows);
        if (pe) throw pe;
      }
      await refreshListings(); router.push(isAdmin ? '/admin?tab=posts' : '/seller?saved=1');
      router.refresh();
    } catch (e2) {
      setErr(errText(e2, lang));
      setBusy(false);
    }
  };

  const room = MAX_PHOTOS - photos.length;
  return (
    <div className="wrap form">
      <div className="crumb"><Link href="/seller">{tx('ประกาศของฉัน', 'My listings')}</Link> › {tx('แก้ไข', 'Edit')}</div>
      <h1>{post.dorm_name}</h1>
      {isAdmin && <div className="alert lock-a">{tx('กำลังแก้ประกาศของคนอื่นในฐานะแอดมิน กดบันทึกแล้วมีผลทันที', 'Editing someone else\'s listing as admin. Changes apply as soon as you save.')}</div>}
      <form onSubmit={save} noValidate>
        <PostFields v={f} onChange={setF} rs={rs} house={post.kind === 'house'} amenities={amenities} />
        <div className="sec"><h3><span>3</span>{tx('ห้อง', 'Rooms')}</h3><div className="in">
          <RoomRows rooms={rooms} onChange={setRooms} rs={rs} house={post.kind === 'house'} />
        </div></div>
        <div className="sec"><h3><span>4</span>{tx('รูปภาพ', 'Photos')} ({photos.length + newPhotos.length}/{MAX_PHOTOS})</h3><div className="in">
          <div className="thumbs edit-thumbs">
            {photos.map((p) => (
              <div key={p.path} className="thumb-x">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl(p.path)} alt={tx('รูปห้อง', 'Room photo')} />
                <button type="button" onClick={() => removePhoto(p.path)} aria-label={tx('ลบรูป', 'Delete photo')}>✕</button>
              </div>
            ))}
          </div>
          {room > 0 && <>
            <label htmlFor="pphotos" style={{ marginTop: 10 }}>{tx(`เพิ่มรูป (ได้อีก ${room} รูป)`, `Add photos (${room} more allowed)`)}</label>
            <input id="pphotos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setNewPhotos([...(e.target.files ?? [])].slice(0, room))} />
            {newPhotos.length > 0 && <p className="note">{tx(`จะเพิ่ม ${newPhotos.length} รูปเมื่อกดบันทึก`, `${newPhotos.length} photo(s) will be added when you save`)}</p>}
          </>}
        </div></div>
        <ConfirmNotice days={confirmDays} lang={lang} />
        <NoContactNotice holdH={holdH} lang={lang} />
        {err && <div className="alert red">{err}</div>}
        <div style={{ display: 'flex', gap: 8 }}>
          <Link className="btn sec" href="/seller" style={{ flex: 1, justifyContent: 'center', display: 'flex' }}>{tx('ยกเลิก', 'Cancel')}</Link>
          <button className="btn" disabled={busy} style={{ flex: 2 }}>{busy ? tx('กำลังบันทึก...', 'Saving...') : tx('บันทึก', 'Save')}</button>
        </div>
      </form>
    </div>
  );
}
