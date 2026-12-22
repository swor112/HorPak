'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { REJECT_REASONS } from '@/lib/config';
import { errText } from '@/lib/db';
import { refreshAll } from '@/lib/refresh-cache';

/** อนุมัติ / ไม่อนุมัติ ตัวตน · ผ่าน: เก็บรูปไว้ตลอดที่บัญชียังใช้งาน · ไม่ผ่าน: ระบบลบรูปอัตโนมัติใน 90 วัน */
export function VerifyReview({ id, partner = false }: { id: number; partner?: boolean }) {
  const router = useRouter();
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (approve: boolean) => {
    const text = approve ? null : reason === 'อื่นๆ' ? detail.trim() : detail.trim() ? `${reason} · ${detail.trim()}` : reason;
    if (!approve && !text) return setErr('เลือก "อื่นๆ" ต้องเขียนรายละเอียดด้วย');
    setBusy(true); setErr('');
    const sb = createClient();
    const { error } = await sb.rpc('admin_review_verification', { p_id: id, p_approve: approve, p_reason: text });
    // ผ่าน: เก็บรูปไว้เป็นหลักฐาน · ไม่ผ่าน: ระบบลบอัตโนมัติ 90 วันหลังแจ้งผล (แอดมินลบเองก่อนได้ที่หน้าผู้ใช้)
    setBusy(false);
    if (error) return setErr(errText(error));
    // อนุมัติพาร์ทเนอร์ = ขึ้นหน้าบริการเสริมทันที ต้องล้างแคชหน้าสาธารณะด้วย
    if (approve && partner) await refreshAll();
    router.refresh();
  };
  return (
    <div>
      <button className="btn" disabled={busy} style={{ width: '100%' }} onClick={() => go(true)}>{partner ? 'อนุมัติ · ขึ้นหน้าบริการเสริมทันที' : 'อนุมัติ'}</button>
      <div style={{ borderTop: '1px dashed var(--line)', marginTop: 12, paddingTop: 12 }}>
        <label htmlFor={`rj${id}`}>ไม่ผ่าน · เหตุผล</label>
        <select id={`rj${id}`} value={reason} onChange={(e) => setReason(e.target.value)}>{REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}</select>
        <label htmlFor={`rt${id}`} style={{ marginTop: 8 }}>รายละเอียดเพิ่มเติม (ผู้ลงประกาศจะเห็นข้อความนี้)</label>
        <textarea id={`rt${id}`} rows={2} value={detail} onChange={(e) => setDetail(e.target.value)} />
        <button className="btn sec" disabled={busy} style={{ width: '100%', marginTop: 8 }} onClick={() => go(false)}>ไม่ผ่าน · ส่งเหตุผลให้ผู้ลงประกาศ</button>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/** ตรวจสลิป: อนุมัติแล้วระบบเลื่อนสถานะคำขอให้อัตโนมัติ */
export function PaymentReview({ id }: { id: number }) {
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (approve: boolean) => {
    if (!approve && !reason.trim()) return setErr('กรุณาระบุเหตุผลที่ไม่ผ่าน');
    setBusy(true); setErr('');
    const { error } = await createClient().rpc('admin_review_payment', { p_id: id, p_approve: approve, p_reason: approve ? null : reason.trim() });
    setBusy(false);
    if (error) setErr(errText(error)); else router.refresh();
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <button className="btn" disabled={busy} onClick={() => go(true)}>ยอดถูกต้อง · อนุมัติ</button>
      <input placeholder="เหตุผลถ้าไม่ผ่าน เช่น ยอดไม่ตรง / สลิปซ้ำ" value={reason} onChange={(e) => setReason(e.target.value)} />
      <button className="btn sec" disabled={busy} onClick={() => go(false)}>ไม่ผ่าน</button>
      {err && <div className="err">{err}</div>}
    </div>
  );
}
