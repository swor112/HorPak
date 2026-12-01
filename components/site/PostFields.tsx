'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { AREAS, type AreaKey } from '@/lib/config';
import { AMENITIES, GENDERS, MAXLEN, isGoogleMapsUrl, type Amenity, type Gender } from '@/lib/amenities';

export type PostFieldsValue = {
  area: AreaKey; zone: string; dorm: string; mapUrl: string; dist: string;
  water: string; elec: string; perk: string; gender: Gender; amenities: string[]; description: string;
};

export const emptyPostFields = (): PostFieldsValue => ({
  area: 'mu', zone: AREAS.mu.z[0], dorm: '', mapUrl: '', dist: '', water: '', elec: '', perk: '',
  gender: 'mixed', amenities: [], description: '',
});

/**
 * เตือนทันทีถ้าข้อความมีข้อมูลติดต่อ (เบอร์/LINE/ลิงก์/โซเชียล)
 * ใช้ตัวตรวจตัวเดียวกับฐานข้อมูล · ฐานข้อมูลตรวจซ้ำอีกครั้งตอนบันทึกเสมอ
 */
export function ContactWarn({ text }: { text: string }) {
  const sb = useMemo(() => createClient(), []);
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    if (!text.trim()) { setReason(null); return; }
    const t = setTimeout(async () => {
      const { data } = await sb.rpc('contact_violation', { p: text });
      setReason((data as string | null) ?? null);
    }, 500);
    return () => clearTimeout(t);
  }, [text, sb]);
  if (!reason) return null;
  return <div className="err">{reason} (ไม่ต้องใส่ช่องทางติดต่อ ผู้สนใจจะเห็นเบอร์และ LINE ของคุณเองหลังชำระผ่านเว็บ)</div>;
}

/** ช่องข้อมูลโพสต์ที่ใช้ร่วมกันระหว่าง "ลงประกาศ" และ "แก้ไขประกาศ" */
export default function PostFields({ v, onChange, rs, amenities = AMENITIES as Amenity[] }: { v: PostFieldsValue; onChange: (v: PostFieldsValue) => void; rs: boolean; amenities?: Amenity[] }) {
  const set = <K extends keyof PostFieldsValue>(k: K, val: PostFieldsValue[K]) => onChange({ ...v, [k]: val });
  const toggle = (key: string) =>
    set('amenities', v.amenities.includes(key) ? v.amenities.filter((a) => a !== key) : [...v.amenities, key]);
  const mapBad = v.mapUrl.trim() !== '' && !isGoogleMapsUrl(v.mapUrl.trim());

  return (
    <>
      <div className="sec"><h3><span>1</span>ที่ตั้ง</h3><div className="in">
        <div className="grid2">
          <div><label htmlFor="parea">เขต <em>*</em></label>
            <select id="parea" value={v.area} onChange={(e) => { const a = e.target.value as AreaKey; onChange({ ...v, area: a, zone: AREAS[a].z[0] }); }}>
              {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{a.n}</option>)}
            </select></div>
          <div><label htmlFor="pzone">โซน <em>*</em></label>
            <select id="pzone" value={v.zone} onChange={(e) => set('zone', e.target.value)}>{AREAS[v.area].z.map((z) => <option key={z}>{z}</option>)}</select></div>
          <div><label htmlFor="pname">{rs ? 'ชื่อหอพักที่เช่าอยู่' : 'ชื่อหอพัก'} <em>*</em></label>
            <input id="pname" maxLength={MAXLEN.dorm_name} value={v.dorm} onChange={(e) => set('dorm', e.target.value)} placeholder="ชื่อหอตามป้าย" />
            <ContactWarn text={v.dorm} /></div>
          <div><label htmlFor="pmap">ลิงก์หมุด Google Maps</label>
            <input id="pmap" type="url" maxLength={MAXLEN.map_url} value={v.mapUrl} onChange={(e) => set('mapUrl', e.target.value)} placeholder="https://maps.app.goo.gl/..." />
            {mapBad && <div className="err">ใส่ได้เฉพาะลิงก์ Google Maps (maps.app.goo.gl หรือ google.com/maps)</div>}</div>
        </div>
        <label htmlFor="pdist">ระยะทางโดยประมาณ</label>
        <input id="pdist" maxLength={MAXLEN.distance_text} value={v.dist} onChange={(e) => set('dist', e.target.value)} placeholder="เช่น ห่าง มมส ประมาณ 1 กม." />
        <ContactWarn text={v.dist} />
        <div className="grid2" style={{ marginTop: 10 }}>
          <div><label htmlFor="pwater">ค่าน้ำต่อหน่วย (บาท) <em>*</em></label><input id="pwater" type="number" inputMode="decimal" min={0} max={1000} value={v.water} onChange={(e) => set('water', e.target.value)} /></div>
          <div><label htmlFor="pelec">ค่าไฟต่อหน่วย (บาท) <em>*</em></label><input id="pelec" type="number" inputMode="decimal" min={0} max={1000} value={v.elec} onChange={(e) => set('elec', e.target.value)} /></div>
        </div>
      </div></div>

      <div className="sec"><h3><span>2</span>รายละเอียดหอ</h3><div className="in">
        {!rs && <>
          <label htmlFor="pgender">ประเภทหอ</label>
          <select id="pgender" value={v.gender} onChange={(e) => set('gender', e.target.value as Gender)}>
            {Object.entries(GENDERS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </>}
        <label style={{ marginTop: 10 }}>สิ่งอำนวยความสะดวก</label>
        <div className="amen-pick">
          {amenities.length === 0 && <span className="note">ยังไม่มีรายการให้เลือก</span>}
          {amenities.map((a) => (
            <label key={a.key} className={`chk amen ${v.amenities.includes(a.key) ? 'on' : ''}`}>
              <input type="checkbox" checked={v.amenities.includes(a.key)} onChange={() => toggle(a.key)} /> {a.label}
            </label>
          ))}
        </div>
        <label htmlFor="pdesc" style={{ marginTop: 10 }}>รายละเอียดเพิ่มเติม</label>
        <textarea id="pdesc" rows={7} maxLength={MAXLEN.description} value={v.description} onChange={(e) => set('description', e.target.value)}
          placeholder={rs ? 'เช่น เหลือสัญญา 6 เดือน ห้องมีตู้เย็นของหอ เพื่อนบ้านเงียบ เหตุผลที่ย้ายออก' : 'เช่น บรรยากาศหอ กฎหอ เวลาเข้าออก ร้านค้าใกล้เคียง การเดินทาง'} />
        <div className="note" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, margin: '4px 0 0' }}>
          <span>ไม่ต้องใส่เบอร์โทร LINE หรือลิงก์ ระบบจะไม่ให้บันทึก</span>
          <span style={{ whiteSpace: 'nowrap', color: v.description.length > MAXLEN.description - 100 ? '#d13c2f' : undefined }}>{v.description.length.toLocaleString('th-TH')}/{MAXLEN.description.toLocaleString('th-TH')}</span>
        </div>
        <ContactWarn text={v.description} />
        {!rs && <>
          <label htmlFor="pperk" style={{ marginTop: 10 }}>ของแถมสำหรับคนที่จองผ่านเว็บ</label>
          <input id="pperk" maxLength={MAXLEN.perk} value={v.perk} onChange={(e) => set('perk', e.target.value)} placeholder="เช่น ซักผ้าฟรี 2 ครั้ง" />
          <ContactWarn text={v.perk} />
        </>}
      </div></div>
    </>
  );
}

/** แปลงค่าฟอร์มเป็นแถวในตาราง posts (ใช้ทั้งตอนสร้างและแก้ไข) */
export const postFieldsToRow = (v: PostFieldsValue, rs: boolean) => ({
  area: v.area, zone: v.zone, dorm_name: v.dorm.trim(),
  map_url: v.mapUrl.trim() && isGoogleMapsUrl(v.mapUrl.trim()) ? v.mapUrl.trim() : null,
  distance_text: v.dist.trim() || null,
  water_rate: Number(v.water), elec_rate: Number(v.elec),
  perk: rs ? null : v.perk.trim() || null,
  gender: rs ? 'mixed' : v.gender,
  amenities: v.amenities,
  description: v.description.trim() || null,
});

/** ตรวจช่องบังคับ คืนรายการที่ขาด */
export const postFieldsMissing = (v: PostFieldsValue) => {
  const miss: string[] = [];
  if (!v.dorm.trim()) miss.push('ชื่อหอพัก');
  if (v.water === '' || v.elec === '') miss.push('ค่าน้ำ/ค่าไฟ');
  if (v.mapUrl.trim() && !isGoogleMapsUrl(v.mapUrl.trim())) miss.push('ลิงก์ Google Maps ให้ถูกต้อง');
  return miss;
};
