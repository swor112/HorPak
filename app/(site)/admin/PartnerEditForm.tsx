'use client';

import { useState } from 'react';
import { AREAS } from '@/lib/config';
import { activeCategories, catName, catOf, fbUrl, type ServiceCategory } from '@/lib/services';
import type { PartnerAccount } from './ServiceAdmin';

/** ค่าที่ส่งให้ admin_edit_service_partner (ฐานข้อมูลตรวจซ้ำทุกช่อง) */
export type PartnerEdit = {
  p_service: string; p_name: string; p_detail: string; p_price: string; p_zones: string[]; p_phone: string; p_line: string; p_facebook: string | null;
};

/** แอดมินแก้ข้อมูลที่ลูกค้าเห็นของพาร์ทเนอร์ */
export default function PartnerEditForm({ p, cats, busy, onSave, onCancel }: {
  p: PartnerAccount; cats: ServiceCategory[]; busy: boolean; onSave: (v: PartnerEdit) => void; onCancel: () => void;
}) {
  const [f, setF] = useState({
    service: p.service, name: p.name, detail: p.detail ?? '', price: p.price_text ?? '', zones: p.zones ?? [],
    phone: p.phone ?? '', line: p.line_id ?? '', facebook: p.facebook ?? '',
  });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f, v: string | string[]) => { setErr(''); setF({ ...f, [k]: v }); };
  const own = catOf(cats, p.service);
  const act = activeCategories(cats);
  const opts = own && !act.includes(own) ? [own, ...act] : act;
  // โซนเดิมที่ไม่อยู่ในรายการแล้วยังแสดงให้เอาออกได้
  const zones = [...new Set([...Object.values(AREAS).flatMap((a) => a.z as readonly string[]), ...(p.zones ?? [])])];
  const from = catOf(cats, f.service)?.price_from;

  const save = () => {
    const fb = f.facebook.trim() ? fbUrl(f.facebook) : null;
    if (!f.name.trim()) return setErr('ใส่ชื่อร้าน');
    if (!f.zones.length) return setErr('เลือกโซนอย่างน้อย 1 โซน');
    if (!f.phone.trim() && !f.line.trim()) return setErr('ใส่เบอร์โทรหรือ LINE อย่างน้อย 1 ช่อง');
    if (f.facebook.trim() && !fb) return setErr('ลิงก์ Facebook ไม่ถูกต้อง');
    onSave({ p_service: f.service, p_name: f.name.trim(), p_detail: f.detail.trim(), p_price: f.price.trim(), p_zones: f.zones, p_phone: f.phone.trim(), p_line: f.line.trim(), p_facebook: fb });
  };

  return (
    <form className="svc-edit" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <p className="note" style={{ margin: 0 }}>แก้ให้ตรงกับที่พาร์ทเนอร์แจ้ง · บันทึกแล้วเปลี่ยนที่หน้าเว็บทันทีถ้าร้านแสดงอยู่</p>
      <label htmlFor="peS">บริการ</label>
      <select id="peS" value={f.service} onChange={(e) => set('service', e.target.value)}>
        {opts.map((c) => <option key={c.key} value={c.key}>{catName(c, 'th')}</option>)}
      </select>
      <label htmlFor="peN">ชื่อร้าน</label>
      <input id="peN" maxLength={80} value={f.name} onChange={(e) => set('name', e.target.value)} />
      <label htmlFor="peP">ราคาเริ่มต้น</label>
      <input id="peP" maxLength={80} value={f.price} onChange={(e) => set('price', e.target.value)} placeholder={from != null ? `ว่าง = ใช้ราคาเริ่มต้นของหมวด (${from} บาท)` : 'เช่น 300 บาท'} />
      <label htmlFor="peT">เบอร์โทร</label>
      <input id="peT" type="tel" maxLength={20} value={f.phone} onChange={(e) => set('phone', e.target.value)} />
      <label htmlFor="peL">LINE ID</label>
      <input id="peL" maxLength={41} autoCapitalize="none" value={f.line} onChange={(e) => set('line', e.target.value)} />
      <label htmlFor="peF">Facebook</label>
      <input id="peF" maxLength={500} autoCapitalize="none" value={f.facebook} onChange={(e) => set('facebook', e.target.value)} placeholder="ลิงก์เพจหรือโปรไฟล์ (เว้นว่างได้)" />
      <label htmlFor="peD">รายละเอียด</label>
      <textarea id="peD" rows={4} maxLength={500} value={f.detail} onChange={(e) => set('detail', e.target.value)} />
      <label>โซน</label>
      <div className="amen-pick jf-zones">{zones.map((z) => (
        <label key={z} className={`chk amen ${f.zones.includes(z) ? 'on' : ''}`}>
          <input type="checkbox" checked={f.zones.includes(z)} onChange={(e) => set('zones', e.target.checked ? [...f.zones, z] : f.zones.filter((x) => x !== z))} /> {z}
        </label>))}</div>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="svc-edit-act">
        <button type="submit" className="btn" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}</button>
        <button type="button" className="btn sec" disabled={busy} onClick={onCancel}>ยกเลิก</button>
      </div>
    </form>
  );
}
