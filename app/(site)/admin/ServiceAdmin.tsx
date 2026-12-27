'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshAll } from '@/lib/refresh-cache';
import { errText, fmtTime } from '@/lib/db';
import { AREAS } from '@/lib/config';
import { activeCategories, catName, catOf, ownerOk, type ServiceCategory, type ServiceKey } from '@/lib/services';
import PartnerPhotos from '@/components/site/PartnerPhotos';
import ServiceCategoryAdmin from './ServiceCategoryAdmin';
import SecureFile from './SecureFile';

/** แถวจาก admin_service_partner_accounts(): ใบสมัคร/พาร์ทเนอร์ + ข้อมูลบัญชีเจ้าของ */
export type PartnerAccount = {
  id: number; service: ServiceKey; name: string; detail: string | null; price_text: string | null; zones: string[];
  phone: string | null; line_id: string | null; sort: number; active: boolean; consent_at: string | null; applied_at: string | null;
  review_status: 'pending' | 'approved' | 'rejected'; reject_reason: string | null; reviewed_at: string | null;
  owner_id: string | null; verified_name: string | null; verify_status: string | null; banned: boolean | null;
  owner_phone: string | null; owner_line: string | null; verified_at: string | null;
  shop_photo: string | null; work_photos: string[] | null; facebook?: string | null;
};
/** หลักฐานยืนยันตัวตนล่าสุดของเจ้าของร้าน (ตาราง verifications) */
export type IdProof = { id: number; status: string; full_name: string; card_path: string | null; selfie_path: string | null; submitted_at: string };
export type SignupConfig = { open: boolean; services: string[]; zones: string[] };

export { ownerOk };
export const ownerLabel = (p: Pick<PartnerAccount, 'owner_id' | 'verify_status' | 'banned' | 'verified_name'>) =>
  !p.owner_id ? 'ไม่มีบัญชี (แอดมินเพิ่มเองแบบเก่า)' : p.banned ? 'บัญชีถูกระงับ' : p.verify_status === 'approved' ? `ยืนยันตัวตนแล้ว · ${p.verified_name ?? ''}`
    : p.verify_status === 'pending' ? 'รอตรวจยืนยันตัวตน' : 'ยังไม่ยืนยันตัวตน';
/** สถานะที่แอดมินเห็นในตาราง */
export const partnerState = (p: PartnerAccount): { label: string; cls: string } =>
  p.review_status === 'pending' ? { label: ownerOk(p) ? 'รอตรวจใบสมัคร' : p.banned ? 'บัญชีถูกระงับ' : p.verify_status === 'pending' ? 'รอตรวจบัตร' : 'รอผู้สมัครส่งบัตร', cls: 'resv' }
    : p.review_status === 'rejected' ? { label: 'ไม่อนุมัติ', cls: 'red' }
      : p.active ? { label: 'แสดงอยู่', cls: 'ok' } : { label: 'ซ่อนอยู่', cls: '' };

type Filter = 'all' | 'pending' | 'shown' | 'hidden' | 'rejected';
const FILTERS: [Filter, string][] = [['all', 'ทั้งหมด'], ['pending', 'รอตรวจ'], ['shown', 'แสดงอยู่'], ['hidden', 'ซ่อนอยู่'], ['rejected', 'ไม่อนุมัติ']];
const inFilter = (p: PartnerAccount, f: Filter) =>
  f === 'all' || (f === 'pending' && p.review_status === 'pending') || (f === 'rejected' && p.review_status === 'rejected')
  || (f === 'shown' && p.review_status === 'approved' && p.active) || (f === 'hidden' && p.review_status === 'approved' && !p.active);
const sm = { padding: '6px 12px', minHeight: 36 } as const;

/**
 * แอดมิน > บริการเสริม · พาร์ทเนอร์กรอกใบสมัครเองที่ /services/join แอดมินไม่ต้องเพิ่มข้อมูลเอง
 *  1) ตั้งค่ารับสมัคร: เปิด/ปิดรวม · เลือกบริการและโซนที่เปิดรับ
 *  2) ใบสมัคร/พาร์ทเนอร์: ตรวจสอบข้อมูล → อนุมัติ (ขึ้นหน้าเว็บ) / ไม่อนุมัติ (มีเหตุผล) · ซ่อน/แสดง · ลบ
 * เว็บไม่เก็บค่าบริการจากพาร์ทเนอร์
 */
export default function ServiceAdmin({ items, signup, cats, ids = {} }: { items: PartnerAccount[]; signup: SignupConfig; cats: ServiceCategory[]; ids?: Record<string, IdProof> }) {
  const SERVICE_KEYS = activeCategories(cats).map((c) => c.key);
  const svcTh = (k: string) => catName(catOf(cats, k), 'th', k);
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [cfg, setCfg] = useState<SignupConfig>(signup);
  const [filter, setFilter] = useState<Filter>(items.some((p) => p.review_status === 'pending') ? 'pending' : 'all');
  const [view, setView] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [price, setPrice] = useState('');
  const allZones = Object.values(AREAS).flatMap((a) => a.z as readonly string[]);
  const dirty = cfg.open !== signup.open || [...cfg.services].sort().join() !== [...signup.services].sort().join() || [...cfg.zones].sort().join() !== [...signup.zones].sort().join();
  const openSvc = SERVICE_KEYS.filter((k) => !cfg.services.includes(k));
  const openZones = allZones.filter((z) => !cfg.zones.includes(z));
  const pending = items.filter((p) => p.review_status === 'pending').length;
  const shown = items.filter((p) => inFilter(p, filter));
  const cur = view === null ? null : items.find((p) => p.id === view) ?? null;

  const proof = cur?.owner_id ? ids[cur.owner_id] : undefined;

  const done = async () => { await refreshAll().catch(() => {}); router.refresh(); };
  const saveCfg = async () => {
    if (cfg.open && (!openSvc.length || !openZones.length)) return setErr('เปิดรับสมัครต้องเปิดอย่างน้อย 1 บริการ และ 1 โซน');
    setBusy(true); setErr(''); setSaved(false);
    const { error } = await sb.rpc('admin_set_partner_signup', { p_open: cfg.open, p_services_closed: cfg.services, p_zones_closed: cfg.zones });
    setBusy(false);
    if (error) return setErr(errText(error));
    setSaved(true);
    await done();
  };
  const act = async (p: PartnerAccount, action: 'approve' | 'reject' | 'hide' | 'show') => {
    if (action === 'approve' && !ownerOk(p)) return setErr(`"${p.name}" อนุมัติไม่ได้: เจ้าของบัญชีต้องยืนยันตัวตนผ่านก่อน (${ownerLabel(p)})`);
    if (action === 'show' && !ownerOk(p)) return setErr(`"${p.name}" เปิดแสดงไม่ได้: ${ownerLabel(p)}`);
    if (action === 'reject' && !reason.trim()) return setErr('ใส่เหตุผลที่ไม่อนุมัติ พาร์ทเนอร์จะเห็นเหตุผลนี้');
    setBusy(true); setErr('');
    const { error } = await sb.rpc('admin_review_service_partner', { p_id: p.id, p_action: action, p_reason: action === 'reject' ? reason.trim() : null });
    setBusy(false);
    if (error) return setErr(errText(error));
    setReason(''); setView(null);
    await done();
  };
  const del = async (p: PartnerAccount) => {
    if (!window.confirm(`ลบ "${p.name}" ออกถาวร? (พาร์ทเนอร์สมัครใหม่ได้)`)) return;
    setBusy(true); setErr('');
    const { error } = await sb.rpc('admin_delete_service_partner', { p_id: p.id });
    const pics = [p.shop_photo, ...(p.work_photos ?? [])].filter((x): x is string => !!x);
    if (!error && pics.length) await sb.storage.from('room-photos').remove(pics);
    setBusy(false);
    if (error) return setErr(errText(error));
    setView(null);
    await done();
  };
  const delPhoto = async (p: PartnerAccount, path: string) => {
    if (!window.confirm('เอารูปนี้ออกถาวร?')) return;
    setBusy(true); setErr('');
    const { error } = await sb.rpc('admin_remove_partner_photo', { p_id: p.id, p_path: path });
    const gone = error ? null : await sb.storage.from('room-photos').remove([path]);
    setBusy(false);
    if (error) return setErr(errText(error));
    await done();
    if (gone && (gone.error || !gone.data?.length)) setErr('เอารูปออกจากหน้าเว็บแล้ว แต่ลบไฟล์ไม่สำเร็จ แจ้งผู้ดูแลระบบ');
  };
  const savePrice = async (p: PartnerAccount) => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('admin_set_partner_price', { p_id: p.id, p_price: price });
    setBusy(false);
    if (error) return setErr(errText(error));
    await done();
  };
  const flip = (k: 'services' | 'zones', v: string) => { setSaved(false); setCfg({ ...cfg, [k]: cfg[k].includes(v) ? cfg[k].filter((x) => x !== v) : [...cfg[k], v] }); };

  return (
    <div>
      <p className="note" style={{ marginTop: -6 }}>พาร์ทเนอร์กรอกใบสมัครเองที่หน้า /services/join เลือกบริการแล้วยืนยันตัวตน · อนุมัติที่เมนู "ตรวจตัวตน" ครั้งเดียว ขึ้นหน้า /services ทันที · คนที่เคยยืนยันตัวตนแล้ว อนุมัติใบสมัครที่ตารางด้านล่าง · เว็บไม่เก็บค่าบริการหรือเปอร์เซ็นต์</p>

      <ServiceCategoryAdmin cats={cats} counts={Object.fromEntries(cats.map((c) => [c.key, items.filter((p) => p.service === c.key).length]))} />

      <div className="box svc-cfg">
        <h3 style={{ marginTop: 0 }}>ตั้งค่ารับสมัคร</h3>
        <div className="seg" role="group" aria-label="รับสมัครพาร์ทเนอร์">
          <button type="button" className={cfg.open ? 'on' : ''} aria-pressed={cfg.open} onClick={() => { setSaved(false); setCfg({ ...cfg, open: true }); }}>เปิดรับสมัคร</button>
          <button type="button" className={!cfg.open ? 'on' : ''} aria-pressed={!cfg.open} onClick={() => { setSaved(false); setCfg({ ...cfg, open: false }); }}>ปิดรับสมัคร</button>
        </div>
        <fieldset disabled={!cfg.open} style={{ border: 0, padding: 0, margin: '10px 0 0', opacity: cfg.open ? 1 : 0.55 }}>
          <label>บริการที่เปิดรับ</label>
          <div className="amen-pick">{SERVICE_KEYS.map((k) => (
            <label key={k} className={`chk amen ${!cfg.services.includes(k) ? 'on' : ''}`}>
              <input type="checkbox" checked={!cfg.services.includes(k)} onChange={() => flip('services', k)} /> {svcTh(k)}
            </label>))}</div>
          <label style={{ marginTop: 10 }}>โซนที่เปิดรับ</label>
          {Object.entries(AREAS).map(([k, a]) => {
            const zs = a.z as readonly string[];
            const allOn = zs.every((z) => !cfg.zones.includes(z));
            return (
              <div key={k} style={{ marginBottom: 6 }}>
                <div className="note" style={{ margin: '4px 0' }}>{a.n}{' '}
                  <button type="button" className="linkbtn" onClick={() => { setSaved(false); setCfg({ ...cfg, zones: allOn ? [...new Set([...cfg.zones, ...zs])] : cfg.zones.filter((z) => !zs.includes(z)) }); }}>{allOn ? 'ปิดทั้งเขต' : 'เปิดทั้งเขต'}</button></div>
                <div className="amen-pick">{zs.map((z) => (
                  <label key={z} className={`chk amen ${!cfg.zones.includes(z) ? 'on' : ''}`}>
                    <input type="checkbox" checked={!cfg.zones.includes(z)} onChange={() => flip('zones', z)} /> {z}
                  </label>))}</div>
              </div>
            );
          })}
        </fieldset>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
          <button type="button" className="btn" disabled={busy || !dirty} onClick={saveCfg}>บันทึกการตั้งค่า</button>
          <span className="note">{signup.open ? `ตอนนี้เปิดรับ ${SERVICE_KEYS.filter((k) => !signup.services.includes(k)).length}/${SERVICE_KEYS.length} บริการ · ${allZones.filter((z) => !signup.zones.includes(z)).length}/${allZones.length} โซน` : 'ตอนนี้ปิดรับสมัคร หน้า /services/join ขึ้นว่าปิดรับสมัคร'}{dirty ? ' · ยังไม่บันทึก' : ''}</span>
          {saved && !dirty && <span className="pill ok">บันทึกแล้ว</span>}
        </div>
      </div>

      <h3>ใบสมัครและพาร์ทเนอร์ {pending > 0 && <span className="pill resv">รอตรวจ {pending}</span>}</h3>
      <div className="seg" role="group" aria-label="กรองรายการ" style={{ marginBottom: 8 }}>
        {FILTERS.map(([k, n]) => (
          <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {n} ({items.filter((p) => inFilter(p, k)).length})</button>))}
      </div>
      {err && <div className="err">{err}</div>}
      <div className="tbl-x"><table className="rooms-t svc-partners"><thead><tr><th>บริการ</th><th>ชื่อ</th><th>บัญชี</th><th>โซน</th><th>สมัครเมื่อ</th><th>สถานะ</th><th></th></tr></thead>
        <tbody>
          {shown.length === 0 && <tr><td colSpan={7} className="note">{items.length ? 'ไม่มีรายการในหมวดนี้' : 'ยังไม่มีใบสมัคร · เปิดรับสมัครแล้วส่งลิงก์ /services/join ให้พาร์ทเนอร์'}</td></tr>}
          {shown.map((p) => {
            const st = partnerState(p);
            return (
              <tr key={p.id}>
                <td>{svcTh(p.service)}</td><td><b>{p.name}</b></td>
                <td className="note"><span className={`pill ${ownerOk(p) ? 'ok' : 'red'}`}>{ownerLabel(p)}</span></td>
                <td className="note">{(p.zones ?? []).join(', ')}</td>
                <td className="note">{p.applied_at ? fmtTime(p.applied_at) : '-'}</td>
                <td><span className={`pill ${st.cls}`}>{st.label}</span></td>
                <td><button type="button" className="btn sec" style={sm} disabled={busy} onClick={() => { setView(p.id); setReason(''); setErr(''); setPrice(p.price_text ?? ''); }}>ตรวจสอบข้อมูล</button></td>
              </tr>
            );
          })}
        </tbody>
      </table></div>

      <div className={`modal svc-pmodal${cur ? ' on' : ''}`} role="dialog" aria-modal="true" aria-label="ตรวจสอบข้อมูลพาร์ทเนอร์" onClick={(e) => { if (e.target === e.currentTarget) setView(null); }}>
        {cur && <div className="mbox" style={{ width: 'min(520px,100%)' }}>
          <h3 style={{ marginTop: 0 }}>{cur.name} <span className={`pill ${partnerState(cur).cls}`}>{partnerState(cur).label}</span></h3>
          <div className="lock open svc-review">
            <div className="row"><span>บริการ</span><span>{svcTh(cur.service)}</span></div>
            <div className="row"><span>โซน</span><span>{(cur.zones ?? []).join(', ')}</span></div>
            <div className="row"><span>ราคา</span><span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <input aria-label="ราคาของพาร์ทเนอร์" maxLength={80} value={price} onChange={(e) => setPrice(e.target.value)} placeholder={catOf(cats, cur.service)?.price_from != null ? `ว่าง = ใช้ราคาเริ่มต้นของหมวด (${catOf(cats, cur.service)!.price_from} บาท)` : 'เช่น เริ่ม 300 บาท'} style={{ flex: 1, minWidth: 160 }} />
              <button type="button" className="btn sec" style={sm} disabled={busy || price.trim() === (cur.price_text ?? '')} onClick={() => savePrice(cur)}>บันทึกราคา</button></span></div>
            <div className="row"><span>เบอร์ที่แสดง</span><span>{cur.phone ?? '-'}</span></div>
            <div className="row"><span>LINE ที่แสดง</span><span>{cur.line_id ?? '-'}</span></div>
            <div className="row"><span>Facebook ที่แสดง</span><span style={{ overflowWrap: 'anywhere' }}>{cur.facebook ? <a href={cur.facebook} target="_blank" rel="noopener noreferrer">{cur.facebook}</a> : '-'}</span></div>
            <div className="row"><span>รายละเอียด</span><span style={{ whiteSpace: 'pre-wrap' }}>{cur.detail ?? '-'}</span></div>
            <div className="row"><span>ยินยอมแสดงข้อมูล</span><span>{cur.consent_at ? fmtTime(cur.consent_at) : 'ยังไม่ยินยอม'}</span></div>
            <div className="row"><span>สมัครเมื่อ</span><span>{cur.applied_at ? fmtTime(cur.applied_at) : '-'}</span></div>
          </div>
          <h4 style={{ margin: '12px 0 4px' }}>รูปที่ลูกค้าจะเห็น</h4>
          {cur.shop_photo || cur.work_photos?.length ? <PartnerPhotos name={cur.name} shop={cur.shop_photo} work={cur.work_photos} busy={busy} onRemove={(x) => delPhoto(cur, x)} /> : <p className="note">ไม่ได้แนบรูป</p>}
          <h4 style={{ margin: '12px 0 4px' }}>บัญชีผู้สมัคร</h4>
          <div className="lock open svc-review">
            <div className="row"><span>ยืนยันตัวตน</span><span className={`pill ${ownerOk(cur) ? 'ok' : 'red'}`}>{ownerLabel(cur)}</span></div>
            <div className="row"><span>ชื่อตามบัตร</span><span>{cur.verified_name ?? '-'}</span></div>
            <div className="row"><span>ยืนยันเมื่อ</span><span>{cur.verified_at ? fmtTime(cur.verified_at) : '-'}</span></div>
            <div className="row"><span>เบอร์ในบัญชี</span><span>{cur.owner_phone ?? '-'}{cur.owner_phone && cur.phone && cur.owner_phone.replace(/\D/g, '') !== cur.phone.replace(/\D/g, '') ? <span className="pill resv" style={{ marginLeft: 6 }}>ไม่ตรงกับเบอร์ที่แสดง</span> : null}</span></div>
            <div className="row"><span>LINE ในบัญชี</span><span>{cur.owner_line ?? '-'}</span></div>
          </div>
          <h4 style={{ margin: '12px 0 4px' }}>บัตรประชาชนและรูปคู่บัตร</h4>
          {proof ? <div className="adm" key={proof.id}>
            <p className="note" style={{ margin: 0 }}>{proof.full_name} · ส่งเมื่อ {fmtTime(proof.submitted_at)} · ทุกครั้งที่เปิดดูจะถูกบันทึก</p>
            <div className="imgs">
              <SecureFile bucket="id-verification" path={proof.card_path} label="รูปหน้าบัตร" purpose={`ตรวจพาร์ทเนอร์ #${cur.id}`} />
              <SecureFile bucket="id-verification" path={proof.selfie_path} label="รูปคู่บัตร" purpose={`ตรวจพาร์ทเนอร์ #${cur.id}`} />
            </div>
          </div> : <p className="note">ผู้สมัครยังไม่ได้ส่งบัตร จึงยังอนุมัติไม่ได้</p>}
          {cur.verify_status === 'pending' && <p className="note">อนุมัติหรือไม่อนุมัติบัตรได้ที่เมนู <a href="/admin?tab=verify">ตรวจตัวตน</a></p>}
          {cur.verify_status === 'rejected' && <p className="note">บัตรรอบล่าสุดไม่ผ่าน รอผู้สมัครส่งใหม่</p>}
          {cur.review_status === 'rejected' && cur.reject_reason && <div className="alert red">เหตุผลที่ไม่อนุมัติ: {cur.reject_reason}</div>}
          {cur.review_status !== 'rejected' && <>
            <label htmlFor="svR" style={{ marginTop: 10 }}>เหตุผลถ้าไม่อนุมัติ <span className="note">(พาร์ทเนอร์จะเห็น)</span></label>
            <input id="svR" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น เบอร์โทรติดต่อไม่ได้ / ข้อมูลไม่ตรงกับบัตร" />
          </>}
          {err && <div className="err">{err}</div>}
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            {cur.review_status === 'pending' && <>
              <button className="btn" disabled={busy || !ownerOk(cur)} onClick={() => act(cur, 'approve')}>อนุมัติ · ขึ้นหน้าบริการเสริม</button>
              <button className="btn sec" disabled={busy} onClick={() => act(cur, 'reject')}>ไม่อนุมัติ</button>
            </>}
            {cur.review_status === 'approved' && (cur.active
              ? <button className="btn sec" disabled={busy} onClick={() => act(cur, 'hide')}>ซ่อนจากหน้าเว็บ</button>
              : <button className="btn" disabled={busy || !ownerOk(cur)} onClick={() => act(cur, 'show')}>แสดงที่หน้าเว็บ</button>)}
            {cur.review_status === 'approved' && <button className="btn sec" disabled={busy} onClick={() => act(cur, 'reject')}>ยกเลิกการอนุมัติ (ใส่เหตุผล)</button>}
            <button className="btn sec" disabled={busy} onClick={() => del(cur)}>ลบรายการนี้</button>
            <button className="btn sec" onClick={() => setView(null)}>ปิด</button>
          </div>
        </div>}
      </div>
    </div>
  );
}
