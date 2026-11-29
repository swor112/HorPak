'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { REJECT_REASONS } from '@/lib/config';
import { errText } from '@/lib/db';

/** อนุมัติ / ไม่อนุมัติ ตัวตน · ผ่าน = เก็บรูปคู่บัตรไว้ · ไม่ผ่าน = ลบรูปทันที */
export function VerifyReview({ id, selfiePath }: { id: number; selfiePath: string | null }) {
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
    // ผ่าน: เก็บรูปคู่บัตรไว้เป็นหลักฐานจนกว่าแอดมินจะลบ · ไม่ผ่าน: ลบรูปทันที (ถ้าลบไม่สำเร็จ ระบบลบให้เองภายในวันถัดไป)
    if (!error && !approve && selfiePath) {
      await sb.rpc('admin_open_file', { p_bucket: 'id-verification', p_path: selfiePath, p_purpose: `ลบรูปคู่บัตรที่ไม่ผ่าน #${id}` });
      const rm = await sb.storage.from('id-verification').remove([selfiePath]);
      if (!rm.error) await sb.rpc('admin_clear_verification_file', { p_id: id, p_which: 'selfie' });
    }
    setBusy(false);
    if (error) setErr(errText(error)); else router.refresh();
  };
  return (
    <div>
      <button className="btn" disabled={busy} style={{ width: '100%' }} onClick={() => go(true)}>อนุมัติ</button>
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
