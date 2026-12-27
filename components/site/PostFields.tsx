'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { AREAS, type AreaKey } from '@/lib/config';
import { AMENITIES, GENDERS, MAXLEN, isGoogleMapsUrl, type Amenity, type Gender } from '@/lib/amenities';
import { GENDER_L, amenEn, pick, place, tr, type Lang } from '@/lib/i18n';
import { useT } from './LangProvider';

export type PostFieldsValue = {
  area: AreaKey; zone: string; dorm: string; mapUrl: string; dist: string;
  water: string; elec: string; perk: string; gender: Gender; amenities: string[]; amenitiesNo: string[]; description: string;
};

export const emptyPostFields = (): PostFieldsValue => ({
  area: 'mu', zone: AREAS.mu.z[0], dorm: '', mapUrl: '', dist: '', water: '', elec: '', perk: '',
  gender: 'mixed', amenities: [], amenitiesNo: [], description: '',
});

/**
 * เตือนทันทีถ้าข้อความมีข้อมูลติดต่อ (เบอร์/LINE/ลิงก์/โซเชียล) หรือคำโฆษณาการพนัน/เว็บภายนอก
 * ใช้ตัวตรวจตัวเดียวกับฐานข้อมูล · ฐานข้อมูลตรวจซ้ำอีกครั้งตอนบันทึกเสมอ
 */
export function ContactWarn({ text, review = false }: { text: string; review?: boolean }) {
  const sb = useMemo(() => createClient(), []);
  const { t: tx } = useT();
  const [warn, setWarn] = useState<{ kind: 'contact' | 'spam'; reason: string } | null>(null);
  useEffect(() => {
    if (!text.trim()) { setWarn(null); return; }
    // ผลของข้อความรอบก่อนที่กลับมาช้า ห้ามทับผลของข้อความล่าสุด
    let cancelled = false;
    const t = setTimeout(async () => {
      const [c, s] = await Promise.all([sb.rpc('contact_violation', { p: text }), sb.rpc('spam_violation', { p: text })]);
      // ข้อมูลติดต่อมาก่อน (ลำดับเดียวกับที่ฐานข้อมูลตรวจตอนบันทึก)
      if (cancelled) return;
      const cr = (c.data as string | null) ?? null, sr = (s.data as string | null) ?? null;
      setWarn(cr ? { kind: 'contact', reason: cr } : sr ? { kind: 'spam', reason: sr } : null);
    }, 500);
    return () => { cancelled = true; clearTimeout(t); };
  }, [text, sb]);
  if (!warn) return null;
  // ข้อความจาก spam_violation เป็นค่าคงที่ภาษาไทยค่าเดียว จึงแปลเองได้
  if (warn.kind === 'spam') return <div className="err">{tx(warn.reason, 'Gambling ads and outside websites are not allowed')} {tx('(ลบคำโฆษณาหรือชื่อเว็บออกก่อน ถึงจะบันทึกได้)', '(Remove the ad wording or site name before saving)')}</div>;
  if (review) return <div className="err">{warn.reason} {tx('(รีวิวและคำตอบรีวิวใส่ช่องทางติดต่อไม่ได้)', '(Reviews and replies cannot include contact details)')}</div>;
  return <div className="err">{warn.reason} {tx('(ไม่ต้องใส่ช่องทางติดต่อ ผู้สนใจจะเห็นเบอร์และ LINE ของคุณเองหลังชำระผ่านเว็บ)', '(No contact details needed: renters see your phone and LINE after paying through the site)')}</div>;
}

/** ช่องข้อมูลโพสต์ที่ใช้ร่วมกันระหว่าง "ลงประกาศ" และ "แก้ไขประกาศ" */
export default function PostFields({ v, onChange, rs, house = false, amenities = AMENITIES as Amenity[], showMissing = false }: { v: PostFieldsValue; onChange: (v: PostFieldsValue) => void; rs: boolean; house?: boolean; amenities?: Amenity[]; /** กดส่งแล้วยังตอบไม่ครบ: เน้นข้อที่ยังไม่ได้ตอบ */ showMissing?: boolean }) {
  const { lang, t } = useT();
  const set = <K extends keyof PostFieldsValue>(k: K, val: PostFieldsValue[K]) => onChange({ ...v, [k]: val });
  const left = amenitiesLeft(v, amenities);
  /** ✓ = มี, ✗ = ไม่มี · ต้องตอบทุกข้อ กดสลับได้แต่ยกเลิกไม่ได้ */
  const mark = (key: string, has: boolean) => {
    const yes = v.amenities.filter((a) => a !== key), no = v.amenitiesNo.filter((a) => a !== key);
    (has ? yes : no).push(key);
    onChange({ ...v, amenities: yes, amenitiesNo: no });
  };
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
          <div><label htmlFor="pname">{rs ? t('ชื่อหอพักที่เช่าอยู่', 'Name of the dorm you rent') : house ? t('ชื่อบ้าน/หมู่บ้าน', 'House or village name') : t('ชื่อหอพัก', 'Dorm name')} <em>*</em></label>
            <input id="pname" maxLength={MAXLEN.dorm_name} value={v.dorm} onChange={(e) => set('dorm', e.target.value)} placeholder={house ? t('เช่น บ้านเดี่ยว หมู่บ้านพฤกษา', 'e.g. Pruksa Village detached house') : t('ชื่อหอตามป้าย', 'Name on the sign')} />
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

      <div className="sec"><h3><span>2</span>{house ? t('รายละเอียดบ้าน', 'House details') : t('รายละเอียดหอ', 'Dorm details')}</h3><div className="in">
        {!rs && <>
          <label htmlFor="pgender">{house ? t('รับผู้เช่า', 'Tenants') : t('ประเภทหอ', 'Dorm type')}</label>
          <select id="pgender" value={v.gender} onChange={(e) => set('gender', e.target.value as Gender)}>
            {Object.keys(GENDERS).map((k) => <option key={k} value={k}>{pick(lang, GENDER_L[k as Gender])}</option>)}
          </select>
        </>}
        <label style={{ marginTop: 10 }}>{t('สิ่งอำนวยความสะดวก', 'Amenities')} <em>*</em></label>
        <div className="note" style={{ margin: '0 0 4px' }}>{t('ต้องตอบทุกข้อ · กด ✓ ถ้ามี · กด ✗ ถ้าไม่มี', 'Answer every item: ✓ if available, ✗ if not')} · <b>{t(`ตอบแล้ว ${amenities.length - left.length}/${amenities.length}`, `${amenities.length - left.length}/${amenities.length} answered`)}</b></div>
        {showMissing && left.length > 0 && <div className="err" role="alert">{t(`เหลืออีก ${left.length} ข้อที่ยังไม่ได้ตอบ (กรอบแดง)`, `${left.length} left to answer (red outline)`)}</div>}
        <div className="amen-pick">
          {amenities.length === 0 && <span className="note">{t('ยังไม่มีรายการให้เลือก', 'Nothing to choose yet')}</span>}
          {amenities.map((a) => {
            const yes = v.amenities.includes(a.key), no = v.amenitiesNo.includes(a.key), name = amenEn(lang, a.key, a.label);
            return (
              <div key={a.key} className={`amen-yn ${yes ? 'yes' : no ? 'no' : showMissing ? 'miss' : ''}`} role="group" aria-label={name}>
                <span className="nm">{name}</span>
                <button type="button" className="y" aria-pressed={yes} aria-label={t(`มี${name}`, `Has ${name}`)} onClick={() => mark(a.key, true)}>✓</button>
                <button type="button" className="n" aria-pressed={no} aria-label={t(`ไม่มี${name}`, `No ${name}`)} onClick={() => mark(a.key, false)}>✗</button>
              </div>
            );
          })}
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
  amenities_no: v.amenitiesNo.filter((k) => !v.amenities.includes(k)),
  description: v.description.trim() || null,
});

/** สิ่งอำนวยความสะดวกที่ยังไม่ได้ตอบว่ามีหรือไม่มี */
export const amenitiesLeft = (v: PostFieldsValue, amenities: readonly Amenity[]) =>
  amenities.filter((a) => !v.amenities.includes(a.key) && !v.amenitiesNo.includes(a.key));

/** เลื่อนไปข้อแรกที่ยังไม่ได้ตอบ (เรียกหลังตั้ง showMissing) */
export const scrollToMissingAmenity = () => setTimeout(() => document.querySelector('.amen-yn.miss')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);

/** ตรวจช่องบังคับ คืนรายการที่ขาด · amenities = รายการที่ต้องตอบให้ครบทุกข้อ */
export const postFieldsMissing = (v: PostFieldsValue, lang: Lang, amenities: readonly Amenity[]) => {
  const t = tr(lang);
  const miss: string[] = [];
  if (!v.dorm.trim()) miss.push(t('ชื่อหอพัก', 'dorm name'));
  if (v.water === '' || v.elec === '') miss.push(t('ค่าน้ำ/ค่าไฟ', 'water/electricity rates'));
  if (v.mapUrl.trim() && !isGoogleMapsUrl(v.mapUrl.trim())) miss.push(t('ลิงก์ Google Maps ให้ถูกต้อง', 'a valid Google Maps link'));
  const left = amenitiesLeft(v, amenities).length;
  if (left) miss.push(t(`สิ่งอำนวยความสะดวกอีก ${left} ข้อ (กด ✓ มี หรือ ✗ ไม่มี)`, `${left} amenities (tap ✓ or ✗)`));
  return miss;
};
