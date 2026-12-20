'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshAll } from '@/lib/refresh-cache';
import { errText, fmtTime } from '@/lib/db';
import { AREAS } from '@/lib/config';
import { SERVICES, SERVICE_KEYS, type ServiceKey, type ServicePartner } from '@/lib/services';

type Form = { service: ServiceKey; name: string; detail: string; price: string; zones: string[]; phone: string; line: string; sort: string; active: boolean; consent: boolean };
const blank = (): Form => ({ service: 'move', name: '', detail: '', price: '', zones: [], phone: '', line: '', sort: '100', active: false, consent: false });
const toForm = (p: ServicePartner): Form => ({ service: p.service, name: p.name, detail: p.detail ?? '', price: p.price_text ?? '', zones: p.zones ?? [],
  phone: p.phone ?? '', line: p.line_id ?? '', sort: String(p.sort), active: p.active, consent: !!p.consent_at });

/** เจ้าของบัญชีของพาร์ทเนอร์ (จาก admin_service_partner_owners) · owner_id null = แอดมินเพิ่มเอง ไม่มีบัญชี */
export type PartnerOwner = { partner_id: number; owner_id: string | null; verified_name: string | null; verify_status: string | null; banned: boolean | null };
/** เปิดแสดงได้ไหม: ต้องสมัครผ่านเว็บ ยืนยันตัวตนผ่าน และไม่ถูกระงับ (ฐานข้อมูลบังคับซ้ำ) */
export const ownerOk = (o: PartnerOwner | undefined) => !!o?.owner_id && o.verify_status === 'approved' && !o.banned;
const ownerLabel = (o: PartnerOwner | undefined) =>
  !o?.owner_id ? 'แอดมินเพิ่มเอง (ไม่มีบัญชี)' : o.banned ? 'บัญชีถูกระงับ' : o.verify_status === 'approved' ? `ยืนยันตัวตนแล้ว · ${o.verified_name ?? ''}`
    : o.verify_status === 'pending' ? 'รอตรวจยืนยันตัวตน' : 'ยังไม่ยืนยันตัวตน';

/** แอดมินจัดการพาร์ทเนอร์บริการเสริม (ย้ายหอ / ทำความสะอาด / ซักผ้า) · ไม่มีค่าบริการผ่านเว็บ */
export default function ServiceAdmin({ items, owners = [], signupOpen = false }: { items: ServicePartner[]; owners?: PartnerOwner[]; signupOpen?: boolean }) {
  const own = new Map(owners.map((o) => [o.partner_id, o]));
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [edit, setEdit] = useState<number | null>(null);
  const [f, setF] = useState<Form>(blank());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF({ ...f, [k]: v });

  const save = async (id: number | null, v: Form) => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('admin_save_service_partner', {
      p_id: id, p_service: v.service, p_name: v.name, p_detail: v.detail, p_price: v.price, p_zones: v.zones,
      p_phone: v.phone, p_line: v.line, p_sort: Number(v.sort) || 100, p_active: v.active,
      // PDPA: เปิดแสดงได้ต่อเมื่อพาร์ทเนอร์ยินยอมแล้ว (ฐานข้อมูลบันทึกเวลายินยอมครั้งแรกเอง)
      p_consent: v.consent,
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return false; }
    await refreshAll(); router.refresh();
    return true;
  };
  const consentAt = edit ? items.find((x) => x.id === edit)?.consent_at ?? null : null;
  const submit = async () => {
    if (!f.zones.length) return setErr('เลือกโซนที่ให้บริการอย่างน้อย 1 โซน');
    if (f.active && !f.consent) return setErr('ต้องได้รับความยินยอมจากพาร์ทเนอร์ก่อนเปิดแสดงบนเว็บ ติ๊กช่องยินยอม หรือบันทึกแบบซ่อนไว้ก่อน'); if (await save(edit, f)) { setEdit(null); setF(blank()); } };
  const toggleSignup = async () => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('admin_set_partner_signup', { p_open: !signupOpen });
    setBusy(false);
    if (error) return setErr(errText(error));
    await refreshAll(); router.refresh();
  };
  const del = async (p: ServicePartner) => {
    if (!window.confirm(`ลบ "${p.name}"?`)) return;
    setBusy(true); setErr('');
    const { error } = await sb.rpc('admin_delete_service_partner', { p_id: p.id });
    setBusy(false);
    if (error) return setErr(errText(error));
    await refreshAll(); router.refresh();
  };

  return (
    <div>
      <p className="note" style={{ marginTop: -6 }}>พาร์ทเนอร์ที่เปิดแสดงจะขึ้นที่หน้า /services ทันที · ลูกค้าติดต่อตรงด้วยเบอร์/LINE · เว็บไม่เก็บค่าบริการหรือเปอร์เซ็นต์</p>
      <div className={`alert ${signupOpen ? 'ok' : ''}`} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span><b>รับสมัครพาร์ทเนอร์: {signupOpen ? 'เปิดอยู่' : 'ปิดอยู่'}</b> · {signupOpen ? 'ผู้ใช้สมัครได้ที่หน้า /services/join' : 'หน้า /services/join ขึ้นว่าปิดรับสมัคร'}</span>
        <button type="button" className="btn sec" style={{ padding: '6px 12px', minHeight: 36 }} disabled={busy} onClick={toggleSignup}>{signupOpen ? 'ปิดรับสมัคร' : 'เปิดรับสมัคร'}</button>
      </div>
      <p className="note">พาร์ทเนอร์ต้องสมัครผ่านหน้าเว็บและยืนยันตัวตนผ่านก่อน ถึงจะเปิดแสดงได้ · ถ้าบัญชีถูกระงับภายหลัง พาร์ทเนอร์จะหายจากหน้าเว็บเอง</p>
      {err && <div className="err">{err}</div>}
      <table className="rooms-t"><thead><tr><th>บริการ</th><th>ชื่อ</th><th>บัญชี</th><th>โซน</th><th>ติดต่อ</th><th>ลำดับ</th><th>แสดง</th><th></th></tr></thead>
        <tbody>
          {items.length === 0 && <tr><td colSpan={8} className="note">ยังไม่มีพาร์ทเนอร์</td></tr>}
          {items.map((p) => (
            <tr key={p.id}>
              <td>{SERVICES[p.service].th}</td><td><b>{p.name}</b></td>
              <td className="note"><span className={`pill ${ownerOk(own.get(p.id)) ? 'ok' : 'red'}`}>{ownerLabel(own.get(p.id))}</span></td>
              <td className="note">{(p.zones ?? []).join(', ')}</td>
              <td className="note">{[p.phone, p.line_id && `LINE ${p.line_id}`].filter(Boolean).join(' · ')}</td>
              <td>{p.sort}</td>
              <td><button type="button" className={`pill ${p.active ? 'ok' : 'red'}`} style={{ border: 0, cursor: 'pointer' }} disabled={busy}
                onClick={() => (!p.active && !ownerOk(own.get(p.id)) ? setErr(`"${p.name}" เปิดแสดงไม่ได้: พาร์ทเนอร์ต้องสมัครผ่านหน้าเว็บและยืนยันตัวตนผ่านก่อน (${ownerLabel(own.get(p.id))})`) : !p.active && !p.consent_at ? setErr(`"${p.name}" ยังไม่มีความยินยอมจากพาร์ทเนอร์ กด "แก้" แล้วติ๊กช่องยินยอมก่อนเปิดแสดง`) : save(p.id, { ...toForm(p), active: !p.active }))}>{p.active ? 'แสดงอยู่' : 'ซ่อน'}</button></td>
              <td style={{ display: 'flex', gap: 6 }}>
                <button className="btn sec" style={{ padding: '6px 12px', minHeight: 36 }} disabled={busy} onClick={() => { setEdit(p.id); setF(toForm(p)); }}>แก้</button>
                <button className="btn sec" style={{ padding: '6px 12px', minHeight: 36 }} disabled={busy} onClick={() => del(p)}>ลบ</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="box" style={{ marginTop: 12 }}><h3>{edit ? 'แก้พาร์ทเนอร์' : 'เพิ่มพาร์ทเนอร์'}</h3>
        <div className="grid2">
          <div><label htmlFor="svS">บริการ</label>
            <select id="svS" value={f.service} onChange={(e) => set('service', e.target.value as ServiceKey)}>{SERVICE_KEYS.map((k) => <option key={k} value={k}>{SERVICES[k].th}</option>)}</select></div>
          <div><label htmlFor="svN">ชื่อร้าน/ชื่อพาร์ทเนอร์ *</label><input id="svN" maxLength={80} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="เช่น ขนย้ายพี่เอก" /></div>
          <div><label htmlFor="svP">ราคา (ข้อความ)</label><input id="svP" maxLength={80} value={f.price} onChange={(e) => set('price', e.target.value)} placeholder="เช่น เริ่ม 500 บาท/เที่ยว" /></div>
          <div><label htmlFor="svT">เบอร์โทร</label><input id="svT" maxLength={20} inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="08x-xxx-xxxx" /></div>
          <div><label htmlFor="svL">LINE ID</label><input id="svL" maxLength={41} value={f.line} onChange={(e) => set('line', e.target.value)} placeholder="@ร้าน หรือ ไอดีส่วนตัว" /></div>
          <div><label htmlFor="svO">ลำดับ (น้อยขึ้นก่อน)</label><input id="svO" type="number" value={f.sort} onChange={(e) => set('sort', e.target.value)} /></div>
        </div>
        <label style={{ marginTop: 10 }}>โซนที่ให้บริการ * <span className="note">(เลือกได้หลายโซน · ชุดเดียวกับโซนหอพัก)</span></label>
        {Object.entries(AREAS).map(([k, a]) => (
          <div key={k} style={{ marginBottom: 6 }}><div className="note" style={{ margin: '4px 0' }}>{a.n}
            {' '}<button type="button" className="linkbtn" onClick={() => { const all = a.z.every((z) => f.zones.includes(z)); set('zones', all ? f.zones.filter((z) => !(a.z as readonly string[]).includes(z)) : [...new Set([...f.zones, ...a.z])]); }}>เลือกทั้งเขต</button></div>
            <div className="amen-pick">{a.z.map((z) => (
              <label key={z} className={`chk amen ${f.zones.includes(z) ? 'on' : ''}`}>
                <input type="checkbox" checked={f.zones.includes(z)} onChange={(e) => set('zones', e.target.checked ? [...f.zones, z] : f.zones.filter((x) => x !== z))} /> {z}
              </label>))}</div>
          </div>
        ))}
        {consentAt
          ? <p className="note" style={{ marginTop: 10 }}>พาร์ทเนอร์ยินยอมให้แสดงชื่อ เบอร์ และ LINE บนเว็บแล้วเมื่อ {fmtTime(consentAt)}</p>
          : <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} /> พาร์ทเนอร์ยินยอมให้แสดงชื่อ เบอร์ และ LINE บนเว็บแล้ว</label>}
        <label className="chk" style={{ marginTop: 6 }}><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> เปิดแสดงที่หน้า /services</label>
        <label htmlFor="svD" style={{ marginTop: 10 }}>รายละเอียด</label>
        <textarea id="svD" maxLength={500} rows={3} value={f.detail} onChange={(e) => set('detail', e.target.value)} placeholder="เช่น มีรถกระบะ 2 คัน ช่วยยกของ ห่อของให้" />
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button className="btn" disabled={busy} onClick={submit}>{edit ? 'บันทึก' : 'เพิ่มพาร์ทเนอร์'}</button>
          {edit && <button className="btn sec" disabled={busy} onClick={() => { setEdit(null); setF(blank()); }}>ยกเลิก</button>}
        </div>
      </div>
    </div>
  );
}
