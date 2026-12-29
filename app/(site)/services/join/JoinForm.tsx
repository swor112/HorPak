'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { currentUser } from '@/lib/supabase/current-user';
import { errText } from '@/lib/db';
import PhotoPick from '@/components/site/PhotoPick';
import { AREAS } from '@/lib/config';
import { place } from '@/lib/i18n';
import Icon, { type IconName } from '@/components/site/Icon';
import { useT } from '@/components/site/LangProvider';
import { DEFAULT_CATEGORIES, activeCategories, catName, catOf, catSub, fbUrl, MAX_WORK_PHOTOS, type ServiceCategory, type ServiceKey } from '@/lib/services';

export type JoinIn = { service: ServiceKey | ''; name: string; detail: string; price: string; zones: string[]; phone: string; line: string; facebook: string; consent: boolean };

const Bar = ({ icon, children }: { icon: IconName; children: React.ReactNode }) => <h3 className="jf-bar"><Icon name={icon} size={20} />{children}</h3>;
const In = ({ icon, children }: { icon: IconName; children: React.ReactNode }) => <div className="jf-in"><Icon name={icon} size={18} />{children}</div>;

/** ช่องที่ยังขาดในใบสมัคร (ฐานข้อมูลตรวจซ้ำใน apply_service_partner) */
export function joinMissing(f: JoinIn, t: (th: string, en: string) => string): string[] {
  const miss: string[] = [];
  if (!f.service) miss.push(t('ประเภทบริการ', 'service type'));
  if (!f.name.trim()) miss.push(t('ชื่อร้าน/ชื่อที่ใช้รับงาน', 'business name'));
  if (!f.zones.length) miss.push(t('โซนที่ให้บริการ', 'service zones'));
  if (!f.phone.trim() && !f.line.trim()) miss.push(t('เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง', 'phone or LINE'));
  if (f.facebook.trim() && !fbUrl(f.facebook)) miss.push(t('ลิงก์ Facebook ที่ถูกต้อง', 'a valid Facebook link'));
  if (!f.consent) miss.push(t('ความยินยอมให้แสดงชื่อและข้อมูลติดต่อ', 'consent to show your name and contact details'));
  return miss;
}

/** สถานะยืนยันตัวตนของบัญชี (profiles.verify_status) */
export type IdStatus = 'none' | 'pending' | 'approved' | 'rejected';

/** services = บริการที่สมัครได้ (เปิดรับ และยังไม่ได้สมัคร) · closedZones = โซนที่แอดมินปิดรับ */
export default function JoinForm({ services, closedZones = [], phone, line, cats = DEFAULT_CATEGORIES, idStatus = 'approved' }: { services: ServiceKey[]; closedZones?: string[]; phone: string; line: string; cats?: ServiceCategory[]; idStatus?: IdStatus }) {
  const router = useRouter();
  const needVerify = idStatus === 'none' || idStatus === 'rejected';
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const free = activeCategories(cats).map((c) => c.key).filter((k) => services.includes(k));
  const areas = Object.entries(AREAS).map(([k, a]) => [k, { n: a.n, z: (a.z as readonly string[]).filter((z) => !closedZones.includes(z)) }] as const).filter(([, a]) => a.z.length > 0);
  const [f, setF] = useState<JoinIn>({ service: free.length === 1 ? free[0] : '', name: '', detail: '', price: '', zones: [], phone, line, facebook: '', consent: false });
  const [shop, setShop] = useState<File[]>([]);
  const [work, setWork] = useState<File[]>([]);
  const [shrinking, setShrinking] = useState(0);
  const picking = (b: boolean) => setShrinking((n) => n + (b ? 1 : -1));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const set = <K extends keyof JoinIn>(k: K, v: JoinIn[K]) => { setF({ ...f, [k]: v }); setErr(''); };
  const svc = (k: ServiceKey) => catName(catOf(cats, k), lang, k);

  const submit = async () => {
    const miss = joinMissing(f, t);
    if (miss.length) return setErr(t('ยังขาด: ', 'Missing: ') + miss.join(', '));
    setBusy(true); setErr('');
    // อัปโหลดรูปก่อน แล้วส่งใบสมัคร · ถ้าส่งไม่ผ่าน ลบรูปที่เพิ่งอัปโหลดทิ้ง
    const paths: string[] = [];
    const drop = async () => { if (paths.length) await sb.storage.from('room-photos').remove(paths); };
    if (shop.length || work.length) {
      let uid: string | undefined;
      try { uid = (await currentUser(sb))?.id; } catch (e) { setBusy(false); return setErr(errText(e, lang)); }
      if (!uid) { setBusy(false); return setErr(t('กรุณาเข้าสู่ระบบใหม่', 'Please log in again')); }
      const at = Date.now();
      for (const [i, file] of [...shop, ...work].entries()) {
        const path = `${uid}/partner-${at}-${i}.jpg`;
        const up = await sb.storage.from('room-photos').upload(path, file, { contentType: 'image/jpeg' });
        if (up.error) { await drop(); setBusy(false); return setErr(t('อัปโหลดรูปไม่สำเร็จ ลองใหม่ หรือเอารูปออกแล้วส่งใบสมัครก่อนได้', 'Photo upload failed. Try again, or remove the photos and send without them.')); }
        paths.push(path);
      }
    }
    const { error } = await sb.rpc('apply_service_partner', {
      p_service: f.service, p_name: f.name, p_detail: f.detail, p_price: f.price, p_zones: f.zones,
      p_phone: f.phone, p_line: f.line, p_consent: f.consent,
      p_shop_photo: shop.length ? paths[0] : null, p_work_photos: paths.slice(shop.length), p_name_consent: f.consent, p_facebook: fbUrl(f.facebook),
    });
    if (error) await drop();
    setBusy(false);
    if (error) return setErr(errText(error, lang));
    // ยังไม่ยืนยันตัวตน → ไปขั้นต่อไปเลย ใบสมัครรอไว้แล้ว
    if (needVerify) return router.push('/verify?kind=partner');
    setDone(true);
    router.refresh();
  };

  if (done) return <div className="alert ok">{t('ส่งใบสมัครแล้ว ทีมงานจะตรวจแล้วเปิดแสดงที่หน้าบริการเสริม ดูสถานะได้ที่หน้านี้', 'Application sent. Our team will review it and list you on the services page. Check the status on this page.')}</div>;

  return (
    <div className="box jf">
      <div className="jf-head">
        <span className="jf-ic"><Icon name="store" size={34} /></span>
        <div><h2>{t('ใบสมัคร', 'Application')}</h2><p className="note">{t('กรอกข้อมูลให้ครบถ้วน เพื่อสมัครเป็นพาร์ทเนอร์กับเรา', 'Fill in your details to become our partner')}</p></div>
      </div>
      <Bar icon="list">{t('เลือกบริการที่จะสมัคร', 'Choose the service category')} <em>*</em></Bar>
      <div className="who jf-who" role="radiogroup" aria-label={t('หมวดบริการ', 'Service category')}>
        {free.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={f.service === k} className={f.service === k ? 'on' : undefined} onClick={() => set('service', k)}>
            <i><Icon name={(catOf(cats, k)?.icon ?? 'sparkles') as IconName} size={22} /></i><b>{svc(k)}</b><span>{catSub(catOf(cats, k), lang)}</span>
          </button>
        ))}
      </div>
      {!f.service ? <p className="note">{t('เลือกบริการก่อน แล้วกรอกข้อมูลต่อได้เลย', 'Pick a service to continue.')}</p> : <>
      <Bar icon="user">{t('ข้อมูลผู้สมัคร', 'Your details')}</Bar>
      <div className="grid2">
        <div><label htmlFor="jN">{t('ชื่อร้าน/ชื่อที่ใช้รับงาน', 'Business name')} <em>*</em></label>
          <In icon="store"><input id="jN" maxLength={80} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder={t('เช่น ขนย้ายพี่โอ๊ต', 'e.g. Oat Moving')} /></In></div>
        <div><label htmlFor="jT">{t('เบอร์โทร', 'Phone')}</label>
          <In icon="phone"><input id="jT" maxLength={20} inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="08x-xxx-xxxx" /></In></div>
        <div><label htmlFor="jL">LINE ID</label>
          <In icon="chat"><input id="jL" maxLength={41} value={f.line} onChange={(e) => set('line', e.target.value)} placeholder={t('@ร้าน หรือ ไอดีส่วนตัว', '@shop or personal ID')} /></In></div>
        <div><label htmlFor="jF">{t('Facebook (ไม่บังคับ)', 'Facebook (optional)')}</label>
          <In icon="facebook"><input id="jF" maxLength={500} value={f.facebook} onChange={(e) => set('facebook', e.target.value)} placeholder={t('วางลิงก์เพจหรือโปรไฟล์', 'Paste your page or profile link')} /></In></div>
        <div><label htmlFor="jP">{t('ราคาเริ่มต้น (ไม่บังคับ)', 'Starting price (optional)')}</label>
          <In icon="tag"><input id="jP" maxLength={80} value={f.price} onChange={(e) => set('price', e.target.value)} placeholder={t('เช่น 500 บาท/เที่ยว', 'e.g. ฿500 per trip')} /></In></div>
      </div>
      <p className="note jf-hint">{t('กรอกเบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง', 'Give a phone number or LINE ID, or both.')}</p>
      <Bar icon="news">{t('ข้อมูลเพิ่มเติม', 'More details')}</Bar>
      <div className="jf-lb"><Icon name="pin" size={18} />{t('โซนที่ให้บริการ', 'Zones you serve')} <em>*</em> <span className="note">{t('(เลือกได้หลายโซน)', '(pick any)')}</span></div>
      {areas.map(([k, a]) => (
        <div key={k} style={{ marginBottom: 8 }}>
          <div className="note" style={{ margin: '4px 0' }}>{place(lang, a.n)}</div>
          <div className="amen-pick jf-zones">{a.z.map((z) => (
            <label key={z} className={`chk amen ${f.zones.includes(z) ? 'on' : ''}`}>
              <input type="checkbox" checked={f.zones.includes(z)} onChange={(e) => set('zones', e.target.checked ? [...f.zones, z] : f.zones.filter((x) => x !== z))} /> {place(lang, z)}
            </label>))}</div>
        </div>
      ))}
      <label htmlFor="jD" className="jf-lb"><Icon name="chat" size={18} />{t('รายละเอียด (ไม่บังคับ)', 'Details (optional)')}</label>
      <textarea id="jD" maxLength={500} rows={3} value={f.detail} onChange={(e) => set('detail', e.target.value)}
        placeholder={t('เช่น มีรถกระบะ 2 คัน ช่วยยกของ ห่อของให้', 'e.g. 2 pickup trucks, we help carry and wrap')} />
      <div className="note jf-count">{f.detail.length} / 500</div>
      <Bar icon="store">{t('รูปให้ลูกค้าดู (ไม่บังคับ)', 'Photos for customers (optional)')}</Bar>
      <label htmlFor="jShop" className="jf-lb">{t('รูปหน้าร้าน (1 รูป)', 'Storefront photo (1)')}</label>
      <PhotoPick id="jShop" max={1} files={shop} onFiles={setShop} onBusy={picking} />
      <label htmlFor="jWork" className="jf-lb">{t('รูปผลงาน (ไม่เกิน 4 รูป)', 'Past work (up to 4)')}</label>
      <PhotoPick id="jWork" max={MAX_WORK_PHOTOS} files={work} onFiles={setWork} onBusy={picking} />
      <p className="note jf-hint">{t('รูปเหล่านี้จะแสดงให้ทุกคนเห็นหลังทีมงานอนุมัติ ห้ามใส่รูปบัตรประชาชน รูปใบหน้าลูกค้า เบอร์โทร หรือ QR · รูปบัตรส่งในขั้นยืนยันตัวตน ซึ่งไม่แสดงต่อสาธารณะ', 'Everyone sees these photos once approved. No ID cards, customer faces, phone numbers or QR codes. ID photos go in the identity step and stay private.')}</p>
      <label className="chk" style={{ marginTop: 10 }}>
        <input type="checkbox" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} />{' '}
        <span>{t('ยินยอมให้ HorSure แสดงชื่อ-นามสกุลตามบัตรประชาชน ชื่อร้าน เบอร์โทร LINE Facebook และรูปที่แนบในใบสมัครนี้บนหน้าบริการเสริม เพื่อให้ลูกค้ารู้ว่าใครเป็นผู้ให้บริการและติดต่อได้ (ขอให้ทีมงานหยุดแสดงได้ทุกเมื่อ)',
          'I agree that HorSure may show my full name as on my ID card, this business name, phone, LINE, Facebook and the photos attached here on the services page so customers know who provides the service and can contact me (ask our team to stop at any time)')} <em>*</em></span>
      </label>
      <Bar icon="shield">{t('ยืนยันตัวตนด้วยบัตรประชาชน', 'Verify with your ID card')} {needVerify && <em>*</em>}</Bar>
      {idStatus === 'approved' ? <div className="alert ok">{t('บัญชีนี้ยืนยันบัตรประชาชนและรูปคู่บัตรผ่านแล้ว ไม่ต้องส่งซ้ำ', 'Your ID card and selfie are already approved. No need to send them again.')}</div>
        : idStatus === 'pending' ? <div className="alert lock-a">{t('ส่งบัตรประชาชนและรูปคู่บัตรแล้ว ทีมงานกำลังตรวจ', 'Your ID card and selfie are being reviewed.')}</div>
          : <div className="jf-id">
            <p>{t('พาร์ทเนอร์ทุกรายต้องยืนยันตัวตนเหมือนเจ้าของหอ กดส่งใบสมัครแล้วระบบพาไปส่ง 2 รูปนี้ทันที', 'Every partner verifies their identity, just like dorm owners. After you send this form we take you straight to upload these 2 photos.')}</p>
            <ol><li>{t('รูปหน้าบัตรประชาชน', 'Photo of your ID card')}</li><li>{t('รูปถ่ายคู่บัตรประชาชน พร้อมกระดาษเขียนรหัสที่ระบบให้', 'Selfie holding your ID card and a paper with the code we give you')}</li></ol>
            <p className="note">{t('ร้านจะยังไม่ขึ้นหน้าเว็บจนกว่าทีมงานจะตรวจบัตรผ่าน · รูปบัตรเห็นได้เฉพาะทีมงาน ลูกค้าไม่เห็น', 'Your business stays off the site until our team approves your ID. Only our team can see the ID photos, never customers.')}</p>
          </div>}
      {err && <div className="err">{err}</div>}
      <button className="btn jf-go" disabled={busy || shrinking > 0} onClick={submit}><Icon name="send" size={22} />{busy ? t('กำลังส่ง...', 'Sending...') : needVerify ? t('ส่งใบสมัคร แล้วไปยืนยันตัวตน', 'Send and verify identity') : t('ส่งใบสมัคร', 'Send application')}</button>
      </>}
    </div>
  );
}
