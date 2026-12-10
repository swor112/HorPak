'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { AREAS, type AreaKey } from '@/lib/config';
import { AMENITIES, GENDERS, MAXLEN, isGoogleMapsUrl, type Amenity, type Gender } from '@/lib/amenities';
import { GENDER_L, amenEn, pick, place, tr, type Lang } from '@/lib/i18n';
import { useT } from './LangProvider';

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
  const { t: tx } = useT();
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
  return <div className="err">{reason} {tx('(ไม่ต้องใส่ช่องทางติดต่อ ผู้สนใจจะเห็นเบอร์และ LINE ของคุณเองหลังชำระผ่านเว็บ)', '(No contact details needed: renters see your phone and LINE after paying through the site)')}</div>;
}

/** ช่องข้อมูลโพสต์ที่ใช้ร่วมกันระหว่าง "ลงประกาศ" และ "แก้ไขประกาศ" */
export default function PostFields({ v, onChange, rs, amenities = AMENITIES as Amenity[] }: { v: PostFieldsValue; onChange: (v: PostFieldsValue) => void; rs: boolean; amenities?: Amenity[] }) {
  const { lang, t } = useT();
  const set = <K extends keyof PostFieldsValue>(k: K, val: PostFieldsValue[K]) => onChange({ ...v, [k]: val });
  const toggle = (key: string) =>
    set('amenities', v.amenities.includes(key) ? v.amenities.filter((a) => a !== key) : [...v.amenities, key]);
  const mapBad = v.mapUrl.trim() !== '' && !isGoogleMapsUrl(v.mapUrl.trim());

  return (
    <>
      <div className="sec"><h3><span>1</span>{t('ที่ตั้ง', 'Location')}</h3><div className="in">
        <div className="grid2">
          <div><label htmlFor="parea">{t('เขต', 'District')} <em>*</em></label>
            <select id="parea" value={v.area} onChange={(e) => { const a = e.target.value as AreaKey; onChange({ ...v, area: a, zone: AREAS[a].z[0] }); }}>
              {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{place(lang, a.n)}</option>)}
            </select></div>
          <div><label htmlFor="pzone">{t('โซน', 'Zone')} <em>*</em></label>
            <select id="pzone" value={v.zone} onChange={(e) => set('zone', e.target.value)}>{AREAS[v.area].z.map((z) => <option key={z} value={z}>{place(lang, z)}</option>)}</select></div>
          <div><label htmlFor="pname">{rs ? t('ชื่อหอพักที่เช่าอยู่', 'Name of the dorm you rent') : t('ชื่อหอพัก', 'Dorm name')} <em>*</em></label>
            <input id="pname" maxLength={MAXLEN.dorm_name} value={v.dorm} onChange={(e) => set('dorm', e.target.value)} placeholder={t('ชื่อหอตามป้าย', 'Name on the sign')} />
            <ContactWarn text={v.dorm} /></div>
          <div><label htmlFor="pmap">{t('ลิงก์หมุด Google Maps', 'Google Maps pin link')}</label>
            <input id="pmap" type="url" maxLength={MAXLEN.map_url} value={v.mapUrl} onChange={(e) => set('mapUrl', e.target.value)} placeholder="https://maps.app.goo.gl/..." />
            {mapBad && <div className="err">{t('ใส่ได้เฉพาะลิงก์ Google Maps (maps.app.goo.gl หรือ google.com/maps)', 'Only Google Maps links are allowed (maps.app.goo.gl or google.com/maps)')}</div>}</div>
        </div>
        <label htmlFor="pdist">{t('ระยะทางโดยประมาณ', 'Approximate distance')}</label>
        <input id="pdist" maxLength={MAXLEN.distance_text} value={v.dist} onChange={(e) => set('dist', e.target.value)} placeholder={t('เช่น ห่าง มมส ประมาณ 1 กม.', 'e.g. about 1 km from MSU')} />
        <ContactWarn text={v.dist} />
        <div className="grid2" style={{ marginTop: 10 }}>
          <div><label htmlFor="pwater">{t('ค่าน้ำต่อหน่วย (บาท)', 'Water per unit (฿)')} <em>*</em></label><input id="pwater" type="number" inputMode="decimal" min={0} max={1000} value={v.water} onChange={(e) => set('water', e.target.value)} /></div>
          <div><label htmlFor="pelec">{t('ค่าไฟต่อหน่วย (บาท)', 'Electricity per unit (฿)')} <em>*</em></label><input id="pelec" type="number" inputMode="decimal" min={0} max={1000} value={v.elec} onChange={(e) => set('elec', e.target.value)} /></div>
        </div>
      </div></div>

      <div className="sec"><h3><span>2</span>{t('รายละเอียดหอ', 'Dorm details')}</h3><div className="in">
        {!rs && <>
          <label htmlFor="pgender">{t('ประเภทหอ', 'Dorm type')}</label>
          <select id="pgender" value={v.gender} onChange={(e) => set('gender', e.target.value as Gender)}>
            {Object.keys(GENDERS).map((k) => <option key={k} value={k}>{pick(lang, GENDER_L[k as Gender])}</option>)}
          </select>
        </>}
        <label style={{ marginTop: 10 }}>{t('สิ่งอำนวยความสะดวก', 'Amenities')}</label>
        <div className="amen-pick">
          {amenities.length === 0 && <span className="note">{t('ยังไม่มีรายการให้เลือก', 'Nothing to choose yet')}</span>}
          {amenities.map((a) => (
            <label key={a.key} className={`chk amen ${v.amenities.includes(a.key) ? 'on' : ''}`}>
              <input type="checkbox" checked={v.amenities.includes(a.key)} onChange={() => toggle(a.key)} /> {amenEn(lang, a.key, a.label)}
            </label>
          ))}
        </div>
        <label htmlFor="pdesc" style={{ marginTop: 10 }}>{t('รายละเอียดเพิ่มเติม', 'More details')}</label>
        <textarea id="pdesc" rows={7} maxLength={MAXLEN.description} value={v.description} onChange={(e) => set('description', e.target.value)}
          placeholder={rs ? t('เช่น เหลือสัญญา 6 เดือน ห้องมีตู้เย็นของหอ เพื่อนบ้านเงียบ เหตุผลที่ย้ายออก', 'e.g. 6 months left on the lease, dorm fridge included, quiet neighbours, why you are moving out') : t('เช่น บรรยากาศหอ กฎหอ เวลาเข้าออก ร้านค้าใกล้เคียง การเดินทาง', 'e.g. atmosphere, dorm rules, curfew, nearby shops, transport')} />
        <div className="note" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, margin: '4px 0 0' }}>
          <span>{t('ไม่ต้องใส่เบอร์โทร LINE หรือลิงก์ ระบบจะไม่ให้บันทึก', 'Do not add phone, LINE or links; they cannot be saved')}</span>
          <span style={{ whiteSpace: 'nowrap', color: v.description.length > MAXLEN.description - 100 ? '#d13c2f' : undefined }}>{v.description.length.toLocaleString('th-TH')}/{MAXLEN.description.toLocaleString('th-TH')}</span>
        </div>
        <ContactWarn text={v.description} />
        {!rs && <>
          <label htmlFor="pperk" style={{ marginTop: 10 }}>{t('ของแถมสำหรับคนที่จองผ่านเว็บ', 'Perk for people who book online')}</label>
          <input id="pperk" maxLength={MAXLEN.perk} value={v.perk} onChange={(e) => set('perk', e.target.value)} placeholder={t('เช่น ซักผ้าฟรี 2 ครั้ง', 'e.g. 2 free laundry loads')} />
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
export const postFieldsMissing = (v: PostFieldsValue, lang: Lang = 'th') => {
  const t = tr(lang);
  const miss: string[] = [];
  if (!v.dorm.trim()) miss.push(t('ชื่อหอพัก', 'dorm name'));
  if (v.water === '' || v.elec === '') miss.push(t('ค่าน้ำ/ค่าไฟ', 'water/electricity rates'));
  if (v.mapUrl.trim() && !isGoogleMapsUrl(v.mapUrl.trim())) miss.push(t('ลิงก์ Google Maps ให้ถูกต้อง', 'a valid Google Maps link'));
  return miss;
};
