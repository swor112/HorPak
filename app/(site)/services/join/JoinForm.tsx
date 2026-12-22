'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { AREAS } from '@/lib/config';
import { place } from '@/lib/i18n';
import { useT } from '@/components/site/LangProvider';
import { DEFAULT_CATEGORIES, activeCategories, catName, catOf, catSub, type ServiceCategory, type ServiceKey } from '@/lib/services';

export type JoinIn = { service: ServiceKey | ''; name: string; detail: string; price: string; zones: string[]; phone: string; line: string; consent: boolean };

/** ช่องที่ยังขาดในใบสมัคร (ฐานข้อมูลตรวจซ้ำใน apply_service_partner) */
export function joinMissing(f: JoinIn, t: (th: string, en: string) => string): string[] {
  const miss: string[] = [];
  if (!f.service) miss.push(t('ประเภทบริการ', 'service type'));
  if (!f.name.trim()) miss.push(t('ชื่อร้าน/ชื่อที่ใช้รับงาน', 'business name'));
  if (!f.zones.length) miss.push(t('โซนที่ให้บริการ', 'service zones'));
  if (!f.phone.trim() && !f.line.trim()) miss.push(t('เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง', 'phone or LINE'));
  if (!f.consent) miss.push(t('ความยินยอมให้แสดงข้อมูลติดต่อ', 'consent to show your contact details'));
  return miss;
}

/** services = บริการที่สมัครได้ (เปิดรับ และยังไม่ได้สมัคร) · closedZones = โซนที่แอดมินปิดรับ */
export default function JoinForm({ services, closedZones = [], phone, line, cats = DEFAULT_CATEGORIES, needVerify = false }: { services: ServiceKey[]; closedZones?: string[]; phone: string; line: string; cats?: ServiceCategory[]; needVerify?: boolean }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const free = activeCategories(cats).map((c) => c.key).filter((k) => services.includes(k));
  const areas = Object.entries(AREAS).map(([k, a]) => [k, { n: a.n, z: (a.z as readonly string[]).filter((z) => !closedZones.includes(z)) }] as const).filter(([, a]) => a.z.length > 0);
  const [f, setF] = useState<JoinIn>({ service: free.length === 1 ? free[0] : '', name: '', detail: '', price: '', zones: [], phone, line, consent: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const set = <K extends keyof JoinIn>(k: K, v: JoinIn[K]) => { setF({ ...f, [k]: v }); setErr(''); };
  const svc = (k: ServiceKey) => catName(catOf(cats, k), lang, k);

  const submit = async () => {
    const miss = joinMissing(f, t);
    if (miss.length) return setErr(t('ยังขาด: ', 'Missing: ') + miss.join(', '));
    setBusy(true); setErr('');
    const { error } = await sb.rpc('apply_service_partner', {
      p_service: f.service, p_name: f.name, p_detail: f.detail, p_price: f.price, p_zones: f.zones,
      p_phone: f.phone, p_line: f.line, p_consent: f.consent,
    });
    setBusy(false);
    if (error) return setErr(errText(error, lang));
    // ยังไม่ยืนยันตัวตน → ไปขั้นต่อไปเลย ใบสมัครรอไว้แล้ว
    if (needVerify) return router.push('/verify?kind=partner');
    setDone(true);
    router.refresh();
  };

  if (done) return <div className="alert ok">{t('ส่งใบสมัครแล้ว ทีมงานจะตรวจแล้วเปิดแสดงที่หน้าบริการเสริม ดูสถานะได้ที่หน้านี้', 'Application sent. Our team will review it and list you on the services page. Check the status on this page.')}</div>;

  return (
    <div className="box">
      <h2>{t('ใบสมัคร', 'Application')}</h2>
      <p className="note">{t('เลือกบริการที่จะสมัคร', 'Choose the service category')} <em>*</em></p>
      <div className="who" role="radiogroup" aria-label={t('หมวดบริการ', 'Service category')}>
        {free.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={f.service === k} className={f.service === k ? 'on' : undefined} onClick={() => set('service', k)}>
            <b>{svc(k)}</b><span>{catSub(catOf(cats, k), lang)}</span>
          </button>
        ))}
      </div>
      {!f.service ? null : <>
      <div className="grid2">
        <div><label htmlFor="jN">{t('ชื่อร้าน/ชื่อที่ใช้รับงาน', 'Business name')} <em>*</em></label>
          <input id="jN" maxLength={80} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder={t('เช่น ขนย้ายพี่โอ๊ต', 'e.g. Oat Moving')} /></div>
        <div><label htmlFor="jT">{t('เบอร์โทร', 'Phone')}</label>
          <input id="jT" maxLength={20} inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="08x-xxx-xxxx" /></div>
        <div><label htmlFor="jL">LINE ID</label>
          <input id="jL" maxLength={41} value={f.line} onChange={(e) => set('line', e.target.value)} placeholder={t('@ร้าน หรือ ไอดีส่วนตัว', '@shop or personal ID')} /></div>
        <div><label htmlFor="jP">{t('ราคา (ไม่บังคับ)', 'Price (optional)')}</label>
          <input id="jP" maxLength={80} value={f.price} onChange={(e) => set('price', e.target.value)} placeholder={t('เช่น เริ่ม 500 บาท/เที่ยว', 'e.g. from ฿500 per trip')} /></div>
      </div>
      <label style={{ marginTop: 10 }}>{t('โซนที่ให้บริการ', 'Zones you serve')} <em>*</em> <span className="note">{t('(เลือกได้หลายโซน)', '(pick any)')}</span></label>
      {areas.map(([k, a]) => (
        <div key={k} style={{ marginBottom: 6 }}>
          <div className="note" style={{ margin: '4px 0' }}>{place(lang, a.n)}</div>
          <div className="amen-pick">{a.z.map((z) => (
            <label key={z} className={`chk amen ${f.zones.includes(z) ? 'on' : ''}`}>
              <input type="checkbox" checked={f.zones.includes(z)} onChange={(e) => set('zones', e.target.checked ? [...f.zones, z] : f.zones.filter((x) => x !== z))} /> {place(lang, z)}
            </label>))}</div>
        </div>
      ))}
      <label htmlFor="jD" style={{ marginTop: 10 }}>{t('รายละเอียด (ไม่บังคับ)', 'Details (optional)')}</label>
      <textarea id="jD" maxLength={500} rows={3} value={f.detail} onChange={(e) => set('detail', e.target.value)}
        placeholder={t('เช่น มีรถกระบะ 2 คัน ช่วยยกของ ห่อของให้', 'e.g. 2 pickup trucks, we help carry and wrap')} />
      <label className="chk" style={{ marginTop: 10 }}>
        <input type="checkbox" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} />{' '}
        {t('ยินยอมให้หอชัวร์แสดงชื่อร้าน เบอร์โทร และ LINE นี้บนหน้าบริการเสริม เพื่อให้ลูกค้าติดต่อได้ (ขอให้ทีมงานหยุดแสดงได้ทุกเมื่อ)',
          'I agree that HorSure may show this name, phone and LINE on the services page so customers can contact me (ask our team to stop at any time)')} <em>*</em>
      </label>
      {err && <div className="err">{err}</div>}
      <button className="btn" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={submit}>{busy ? t('กำลังส่ง...', 'Sending...') : needVerify ? t('ส่งใบสมัคร แล้วไปยืนยันตัวตน', 'Send and verify identity') : t('ส่งใบสมัคร', 'Send application')}</button>
      </>}
    </div>
  );
}
