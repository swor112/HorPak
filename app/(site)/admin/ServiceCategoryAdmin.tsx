'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshAll } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import { NotImageError, cleanHero } from '@/lib/image';
import Icon from '@/components/site/Icon';
import { SERVICE_ICONS, catIcon, catPhotoUrl, type ServiceCategory } from '@/lib/services';

type Draft = {
  key: string; th: string; en: string; sub_th: string; sub_en: string; icon: string;
  price: string; sort: string; active: boolean; photo_path: string | null;
};
const blank = (sort: number): Draft => ({ key: '', th: '', en: '', sub_th: '', sub_en: '', icon: 'sparkles', price: '', sort: String(sort), active: true, photo_path: null });
const toDraft = (c: ServiceCategory): Draft => ({
  key: c.key, th: c.th, en: c.en, sub_th: c.sub_th ?? '', sub_en: c.sub_en ?? '', icon: c.icon,
  price: c.price_from == null ? '' : String(c.price_from), sort: String(c.sort), active: c.active, photo_path: c.photo_path,
});

/** ตรวจก่อนส่ง (ฐานข้อมูลตรวจซ้ำใน admin_save_service_category) */
export function categoryMissing(d: Draft, isNew: boolean, keys: string[]): string | null {
  const k = d.key.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{1,29}$/.test(k)) return 'รหัสหมวดใช้ a-z ตัวเลข และ _ ขึ้นต้นด้วยตัวอักษร ยาว 2–30 ตัว เช่น repair';
  if (isNew && keys.includes(k)) return 'มีรหัสหมวดนี้แล้ว';
  if (!d.th.trim()) return 'ใส่ชื่อหมวด (ไทย)';
  if (d.price !== '' && !(Number.isInteger(Number(d.price)) && Number(d.price) >= 0 && Number(d.price) <= 1_000_000)) return 'ราคาเริ่มต้นใส่เป็นตัวเลขบาท 0–1,000,000 (หรือเว้นว่าง)';
  return null;
}

/**
 * แอดมิน > บริการเสริม > หมวดบริการ: เพิ่ม/แก้หมวด รูปภาพ ราคาเริ่มต้น ลำดับ เปิด/ปิด
 * รูปย่อไม่เกิน 200 KB แล้วเก็บที่ site-assets/services/<key>-<เวลา>.jpg · ลบหมวดได้เฉพาะที่ไม่มีพาร์ทเนอร์
 */
export default function ServiceCategoryAdmin({ cats, counts }: { cats: ServiceCategory[]; counts: Record<string, number> }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [edit, setEdit] = useState<{ d: Draft; isNew: boolean } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const keys = cats.map((c) => c.key);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => edit && setEdit({ ...edit, d: { ...edit.d, [k]: v } });
  const open = (d: Draft, isNew: boolean) => { setEdit({ d, isNew }); setFile(null); setPreview(null); setErr(''); };
  const done = async () => { setEdit(null); await refreshAll().catch(() => {}); router.refresh(); };

  const save = async () => {
    if (!edit) return;
    const { d, isNew } = edit;
    const miss = categoryMissing(d, isNew, keys);
    if (miss) return setErr(miss);
    const key = d.key.trim().toLowerCase();
    setBusy(true); setErr('');
    try {
      let path = d.photo_path;
      if (file) {
        let clean: File;
        try { clean = await cleanHero(file); } catch (e) {
          throw new Error(e instanceof NotImageError ? 'ไฟล์นี้ไม่ใช่รูปภาพ เลือกรูป JPG, PNG หรือ WebP' : 'ย่อรูปนี้ไม่ได้ ลองเลือกรูปอื่น');
        }
        path = `services/${key}-${Date.now()}.jpg`;
        const up = await sb.storage.from('site-assets').upload(path, clean, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
      }
      const { error } = await sb.rpc('admin_save_service_category', {
        p_key: key, p_th: d.th, p_en: d.en, p_sub_th: d.sub_th, p_sub_en: d.sub_en, p_icon: d.icon,
        p_photo_path: path, p_price_from: d.price === '' ? null : Number(d.price), p_sort: Number(d.sort) || 100, p_active: d.active,
      });
      if (error) {
        // บันทึกไม่ผ่าน: ลบรูปที่เพิ่งอัปโหลด ไม่ให้ค้างในที่เก็บไฟล์
        if (path && file) await sb.storage.from('site-assets').remove([path]);
        throw error;
      }
      // รูปเก่าที่ถูกแทนหรือถูกเอาออก ลบทิ้ง (ลบไม่สำเร็จก็ไม่เป็นไร)
      const old = cats.find((c) => c.key === key)?.photo_path;
      if (old && old !== path) await sb.storage.from('site-assets').remove([old]);
      await done();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const del = async (c: ServiceCategory) => {
    if (!window.confirm(`ลบหมวด "${c.th}" ถาวร?`)) return;
    setBusy(true); setErr('');
    const { data, error } = await sb.rpc('admin_delete_service_category', { p_key: c.key });
    setBusy(false);
    if (error) return setErr(errText(error));
    if (typeof data === 'string' && data) await sb.storage.from('site-assets').remove([data]);
    await done();
  };

  const d = edit?.d;
  const img = preview ?? catPhotoUrl(d?.photo_path);
  return (
    <div className="box">
      <h3 style={{ marginTop: 0 }}>หมวดบริการ ({cats.length})</h3>
      <p className="note" style={{ marginTop: -6 }}>เพิ่มหมวดใหม่ ใส่รูป และตั้งราคาเริ่มต้นได้ · หมวดที่ปิดจะไม่แสดงที่หน้าบริการเสริมและเมนู · ลบได้เฉพาะหมวดที่ยังไม่มีพาร์ทเนอร์</p>
      {err && !edit && <div className="err">{err}</div>}
      <div className="tbl-x"><table className="rooms-t"><thead><tr><th>รูป</th><th>หมวด</th><th>ราคาเริ่มต้น</th><th>ลำดับ</th><th>พาร์ทเนอร์</th><th>สถานะ</th><th></th></tr></thead>
        <tbody>
          {cats.map((c) => (
            <tr key={c.key}>
              <td>{catPhotoUrl(c.photo_path) ? <img className="cat-thumb" src={catPhotoUrl(c.photo_path)!} alt="" /> : <Icon name={catIcon(c)} />}</td>
              <td><b>{c.th}</b><br /><span className="note">{c.en} · {c.key}</span></td>
              <td>{c.price_from == null ? <span className="note">-</span> : `${c.price_from.toLocaleString('th-TH')} บาท`}</td>
              <td>{c.sort}</td>
              <td>{counts[c.key] ?? 0}</td>
              <td><span className={`pill ${c.active ? 'ok' : ''}`}>{c.active ? 'เปิด' : 'ปิด'}</span></td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button type="button" className="btn sec" style={{ padding: '6px 12px', minHeight: 36 }} disabled={busy} onClick={() => open(toDraft(c), false)}>แก้ไข</button>{' '}
                {!(counts[c.key] > 0) && <button type="button" className="btn sec" style={{ padding: '6px 12px', minHeight: 36 }} disabled={busy} onClick={() => del(c)}>ลบ</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <button type="button" className="btn" style={{ marginTop: 10 }} disabled={busy} onClick={() => open(blank((Math.max(0, ...cats.map((c) => c.sort)) || 0) + 10), true)}>+ เพิ่มหมวดบริการ</button>

      <div className={`modal${edit ? ' on' : ''}`} role="dialog" aria-modal="true" aria-label="แก้ไขหมวดบริการ" onClick={(e) => { if (e.target === e.currentTarget) setEdit(null); }}>
        {edit && d && <div className="mbox" style={{ width: 'min(560px,100%)' }}>
          <h3 style={{ marginTop: 0 }}>{edit.isNew ? 'เพิ่มหมวดบริการ' : `แก้ไขหมวด "${d.th}"`}</h3>
          <div className="grid2">
            <div><label htmlFor="ckTh">ชื่อหมวด (ไทย) <em>*</em></label><input id="ckTh" maxLength={40} value={d.th} onChange={(e) => set('th', e.target.value)} placeholder="เช่น ซ่อมแอร์" /></div>
            <div><label htmlFor="ckEn">ชื่อหมวด (อังกฤษ)</label><input id="ckEn" maxLength={40} value={d.en} onChange={(e) => set('en', e.target.value)} placeholder="e.g. A/C repair" /></div>
            <div><label htmlFor="ckKey">รหัสหมวด (ภาษาอังกฤษตัวเล็ก) <em>*</em></label><input id="ckKey" maxLength={30} value={d.key} disabled={!edit.isNew} onChange={(e) => set('key', e.target.value.toLowerCase())} placeholder="เช่น aircon" />
              {!edit.isNew && <span className="note">เปลี่ยนรหัสไม่ได้หลังสร้าง</span>}</div>
            <div><label htmlFor="ckPrice">ราคาเริ่มต้น (บาท)</label><input id="ckPrice" type="number" inputMode="numeric" min={0} max={1000000} value={d.price} onChange={(e) => set('price', e.target.value)} placeholder="เว้นว่าง = ไม่แสดง" /></div>
            <div><label htmlFor="ckSubTh">คำอธิบายสั้น (ไทย)</label><input id="ckSubTh" maxLength={120} value={d.sub_th} onChange={(e) => set('sub_th', e.target.value)} /></div>
            <div><label htmlFor="ckSubEn">คำอธิบายสั้น (อังกฤษ)</label><input id="ckSubEn" maxLength={120} value={d.sub_en} onChange={(e) => set('sub_en', e.target.value)} /></div>
            <div><label htmlFor="ckSort">ลำดับ (น้อยขึ้นก่อน)</label><input id="ckSort" type="number" min={0} max={10000} value={d.sort} onChange={(e) => set('sort', e.target.value)} /></div>
            <div><label>สถานะ</label>
              <div className="seg" role="group" aria-label="เปิดหรือปิดหมวด">
                <button type="button" className={d.active ? 'on' : ''} aria-pressed={d.active} onClick={() => set('active', true)}>เปิด</button>
                <button type="button" className={!d.active ? 'on' : ''} aria-pressed={!d.active} onClick={() => set('active', false)}>ปิด</button>
              </div></div>
          </div>
          <label style={{ marginTop: 10 }}>ไอคอน (แสดงเมื่อไม่มีรูป และในเมนู)</label>
          <div className="amen-pick">{SERVICE_ICONS.map((ic) => (
            <label key={ic} className={`chk amen ${d.icon === ic ? 'on' : ''}`} title={ic}>
              <input type="radio" name="ckIcon" checked={d.icon === ic} onChange={() => set('icon', ic)} /> <Icon name={catIcon({ icon: ic })} size={18} />
            </label>))}</div>
          <label htmlFor="ckPhoto" style={{ marginTop: 10 }}>รูปภาพหมวด (ย่อให้อัตโนมัติ ไม่เกิน 200 KB)</label>
          {img && <img src={img} alt="" style={{ display: 'block', width: '100%', maxHeight: 180, objectFit: 'cover', borderRadius: 8, margin: '4px 0' }} />}
          <input id="ckPhoto" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); setPreview(f ? URL.createObjectURL(f) : null); }} />
          {(d.photo_path || file) && <button type="button" className="linkbtn" onClick={() => { setFile(null); setPreview(null); set('photo_path', null); }}>เอารูปออก</button>}
          <p className="note">ใช้รูปที่มีสิทธิ์ใช้ ไม่มีใบหน้าคน เบอร์โทร หรือ QR</p>
          {err && <div className="err">{err}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="button" className="btn sec" style={{ flex: 1 }} onClick={() => setEdit(null)}>ยกเลิก</button>
            <button type="button" className="btn" style={{ flex: 2 }} disabled={busy} onClick={save}>{busy ? 'กำลังบันทึก...' : 'บันทึกหมวด'}</button>
          </div>
        </div>}
      </div>
    </div>
  );
}
