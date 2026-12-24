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
    if (approve && partner) await refreshAll().catch(() => {});
    router.refresh();
  };
  return (
    <div>
      <button className="btn" disabled={busy} style={{ width: '100%' }} onClick={() => go(true)}>{partner ? 'อนุมัติ · ขึ้นหน้าบริการเสริมทันที' : 'อนุมัติ'}</button>
      <div style={{ borderTop: '1px dashed var(--line)', marginTop: 12, paddingTop: 12 }}>
        <label htmlFor={`rj${id}`}>ไม่ผ่าน · เหตุผล</label>
        <select id={`rj${id}`} value={reason} onChange={(e) => setReason(e.target.value)}>{REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}</select>
        <label htmlFor={`rt${id}`} style={{ marginTop: 8 }}>รายละเอียดเพิ่มเติม (ผู้ลงประกาศจะเห็นข้อความนี้)</label>
        <textarea id={`rt${id}`} rows={2} maxLength={450} value={detail} onChange={(e) => setDetail(e.target.value)} />
        <button className="btn sec" disabled={busy} style={{ width: '100%', marginTop: 8 }} onClick={() => go(false)}>ไม่ผ่าน · ส่งเหตุผลให้ผู้ลงประกาศ</button>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

export type SlipDup = { id: number; status: string; when: string; samePayer: boolean };
const DUP_STATUS: Record<string, string> = { approved: 'อนุมัติแล้ว', rejected: 'ไม่ผ่าน', pending: 'รอตรวจ' };

/**
 * ตรวจสลิป: อนุมัติแล้วระบบเลื่อนสถานะคำขอให้อัตโนมัติ
 * dups = ใบอื่นที่แนบไฟล์เดียวกัน · noFile = ไม่พบไฟล์ใน Storage ตอนส่ง · knownRef = เลขอ้างอิงที่ SlipOK อ่านได้ (ใส่ให้ก่อน)
 */
export function PaymentReview({ id, dups = [], noFile = false, knownRef = '' }: { id: number; dups?: SlipDup[]; noFile?: boolean; knownRef?: string }) {
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [tref, setTref] = useState(knownRef);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const used = dups.some((d) => d.status === 'approved');
  const go = async (approve: boolean) => {
    if (!approve && !reason.trim()) return setErr('กรุณาระบุเหตุผลที่ไม่ผ่าน');
    if (approve && !tref.trim() && !window.confirm('ยังไม่ได้กรอกเลขอ้างอิงในสลิป ระบบจะเช็กไม่ได้ว่าสลิปนี้เคยใช้แล้วหรือยัง อนุมัติต่อไหม?')) return;
    setBusy(true); setErr('');
    const { error } = await createClient().rpc('admin_review_payment', {
      p_id: id, p_approve: approve, p_reason: approve ? null : reason.trim(), p_trans_ref: approve ? tref.trim() || null : null,
    });
    setBusy(false);
    if (error) return setErr(errText(error));
    // อนุมัติ = ห้องขึ้น "ติดจอง" ต้องล้างแคชให้ทุกคนเห็นทันที
    await refreshAll().catch(() => {}); router.refresh();
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {dups.length > 0 && (
        <div className="alert red" role="alert" style={{ margin: 0 }}>
          <b>{used ? 'สลิปซ้ำ: ไฟล์นี้เคยอนุมัติไปแล้ว' : 'ระวังสลิปซ้ำ: ไฟล์นี้เคยถูกส่งมาแล้ว'}</b>
          {dups.map((d) => <div key={d.id}>ใบ #{d.id} · {DUP_STATUS[d.status] ?? d.status} · {d.when} · {d.samePayer ? 'ผู้ส่งคนเดียวกัน' : 'ผู้ส่งคนละคน'}</div>)}
        </div>
      )}
      {noFile && <div className="alert red" role="alert" style={{ margin: 0 }}>ไม่พบไฟล์สลิปในระบบ อย่าอนุมัติจนกว่าจะเห็นยอดเข้าบัญชีจริง</div>}
      <label htmlFor={`tr${id}`} style={{ margin: 0 }}>เลขอ้างอิง / รหัสธุรกรรมในสลิป (ใช้เช็กสลิปซ้ำ)</label>
      <input id={`tr${id}`} placeholder="พิมพ์ตามในสลิป" autoComplete="off" autoCapitalize="off" maxLength={100} value={tref} onChange={(e) => setTref(e.target.value)} />
      <button className="btn" disabled={busy || used} onClick={() => go(true)}>ยอดถูกต้อง · อนุมัติ</button>
      <input aria-label="เหตุผลที่ไม่ผ่าน" placeholder="เหตุผลถ้าไม่ผ่าน เช่น ยอดไม่ตรง / สลิปซ้ำ" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      <button className="btn sec" disabled={busy} onClick={() => go(false)}>ไม่ผ่าน</button>
      {err && <div className="err">{err}</div>}
    </div>
  );
}
