'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshAll } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import type { Amenity } from '@/lib/amenities';

/** แอดมินจัดการรายการสิ่งอำนวยความสะดวก: เพิ่ม/แก้ชื่อ/ลำดับ/เปิด-ปิด/ลบ */
export default function AmenityAdmin({ items }: { items: Amenity[] }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');

  /** คืน true = บันทึกสำเร็จ */
  const save = async (key: string, label: string, sort: number, active: boolean) => {
    setBusy(key); setErr('');
    const { error } = await sb.rpc('admin_save_amenity', { p_key: key, p_label: label, p_sort: sort, p_active: active });
    setBusy('');
    if (error) { setErr(errText(error)); return false; }
    await refreshAll().catch(() => {}); router.refresh();
    return true;
  };
  const del = async (key: string, label: string) => {
    if (!window.confirm(`ลบ "${label}"? (ลบได้เฉพาะรายการที่ยังไม่มีประกาศใช้ ไม่งั้นให้ปิดใช้แทน)`)) return;
    setBusy(key); setErr('');
    const { error } = await sb.rpc('admin_delete_amenity', { p_key: key });
    setBusy('');
    if (error) return setErr(errText(error));
    await refreshAll().catch(() => {}); router.refresh();
  };
  const add = async () => {
    const key = newKey.trim().toLowerCase();
    if (!key || !newLabel.trim()) return setErr('ใส่รหัสและชื่อรายการ');
    if (items.some((a) => a.key === key)) return setErr(`มีรหัส "${key}" แล้ว แก้ชื่อได้ในตารางด้านบน`);
    const sort = (items.reduce((m, a) => Math.max(m, a.sort ?? 0), 0) || 0) + 10;
    if (await save(key, newLabel.trim(), sort, true)) { setNewKey(''); setNewLabel(''); }
  };

  return (
    <div>
      <p className="note" style={{ marginTop: -6 }}>แก้แล้วมีผลกับฟอร์มลงประกาศและตัวกรองค้นหาทันที · ปิดใช้ = ไม่ให้ติ๊กใหม่ แต่ประกาศเก่าที่มีอยู่ยังแสดงป้ายได้</p>
      {err && <div className="err">{err}</div>}
      <table className="rooms-t amen-admin"><thead><tr><th>ชื่อที่แสดง</th><th>รหัส</th><th>ลำดับ</th><th>แสดง</th><th></th></tr></thead>
        <tbody>
          {items.map((a) => <AmenityRow key={a.key} a={a} busy={busy === a.key} onSave={save} onDelete={del} />)}
        </tbody>
      </table>
      <div className="box" style={{ marginTop: 12 }}><h3>เพิ่มรายการใหม่</h3>
        <div className="grid2">
          <div><label htmlFor="amL">ชื่อที่แสดง</label><input id="amL" maxLength={40} value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="เช่น ลิฟต์" /></div>
          <div><label htmlFor="amK">รหัส (a-z, 0-9, _)</label><input id="amK" maxLength={31} value={newKey} onChange={(e) => setNewKey(e.target.value.replace(/[^a-z0-9_]/g, ''))} placeholder="เช่น lift" /></div>
        </div>
        <button className="btn" style={{ marginTop: 10 }} disabled={!!busy} onClick={add}>เพิ่มรายการ</button>
      </div>
    </div>
  );
}

function AmenityRow({ a, busy, onSave, onDelete }: { a: Amenity; busy: boolean; onSave: (k: string, l: string, s: number, act: boolean) => void; onDelete: (k: string, l: string) => void }) {
  const [label, setLabel] = useState(a.label);
  const [sort, setSort] = useState(String(a.sort ?? 100));
  const changed = label !== a.label || Number(sort) !== (a.sort ?? 100);
  return (
    <tr>
      <td><input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} style={{ minHeight: 38 }} /></td>
      <td><span className="note">{a.key}</span></td>
      <td><input type="number" value={sort} onChange={(e) => setSort(e.target.value)} style={{ width: 70, minHeight: 38 }} /></td>
      <td><button type="button" className={`pill ${(a.active ?? true) ? "ok" : "red"}`} style={{ border: 0, cursor: 'pointer' }} disabled={busy}
        onClick={() => onSave(a.key, a.label, a.sort ?? 100, !(a.active ?? true))}>{(a.active ?? true) ? "แสดงอยู่" : "ปิดใช้"}</button></td>
      <td style={{ display: 'flex', gap: 6 }}>
        {changed && <button className="btn" style={{ padding: '6px 12px', minHeight: 36 }} disabled={busy} onClick={() => onSave(a.key, label, Number(sort) || 100, a.active ?? true)}>บันทึก</button>}
        <button className="btn sec" style={{ padding: '6px 12px', minHeight: 36 }} disabled={busy} onClick={() => onDelete(a.key, a.label)}>ลบ</button>
      </td>
    </tr>
  );
}
