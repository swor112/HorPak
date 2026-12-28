'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { sendErrText, uploadChatFile } from '@/lib/support';
import { FilePicker, FilePreview } from '@/components/site/ChatFile';
import { refreshAll } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import { useT } from '@/components/site/LangProvider';

function useAct() {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc(fn, args);
    setBusy(false);
    if (error) { setErr(errText(error)); return false; }
    await refreshAll().catch(() => {}); router.refresh();
    return true;
  };
  return { sb, busy, err, setErr, rpc };
}

/** คิวรายงาน: ซ่อนประกาศ (ปิดทุกรายงานของประกาศนี้) หรือยกเลิกรายงาน */
export function ReportResolve({ postId, hidden }: { postId: number; hidden: boolean }) {
  const { busy, err, rpc } = useAct();
  const [note, setNote] = useState('');
  return (
    <div className="case-act">
      <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)}
        placeholder={hidden ? 'บันทึกสั้นๆ (ถ้ามี)' : 'เหตุผลที่ซ่อน (เจ้าของประกาศจะเห็น)'} />
      <div className="adm-act">
        {!hidden && <button className="btn" disabled={busy || !note.trim()} onClick={() => rpc('admin_resolve_reports', { p_post_id: postId, p_action: 'hide', p_note: note })}>ซ่อนประกาศ</button>}
        <button className="btn sec" disabled={busy} onClick={() => rpc('admin_resolve_reports', { p_post_id: postId, p_action: 'dismiss', p_note: note })}>
          {hidden ? 'ปิดรายงาน (ซ่อนไว้แล้ว)' : 'ไม่มีปัญหา ยกเลิกรายงาน'}
        </button>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/** คิวรายงานรีวิว: ซ่อนรีวิว (ปิดทุกรายงานของรีวิวนี้) หรือยกเลิกรายงาน · แบบเดียวกับ ReportResolve */
export function ReviewReportResolve({ reviewId, hidden }: { reviewId: number; hidden: boolean }) {
  const { busy, err, rpc } = useAct();
  const { t } = useT();
  const [note, setNote] = useState('');
  return (
    <div className="case-act">
      <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} aria-label={t('บันทึกของแอดมิน', 'Admin note')}
        placeholder={t('บันทึกสั้นๆ (ถ้ามี · ผู้ใช้ไม่เห็น)', 'Short note (optional, users do not see it)')} />
      <div className="adm-act">
        {!hidden && <button className="btn" disabled={busy} onClick={() => rpc('admin_resolve_review_reports', { p_review_id: reviewId, p_action: 'hide', p_note: note })}>{t('ซ่อนรีวิว', 'Hide review')}</button>}
        <button className="btn sec" disabled={busy} onClick={() => rpc('admin_resolve_review_reports', { p_review_id: reviewId, p_action: 'dismiss', p_note: note })}>
          {hidden ? t('ปิดรายงาน (ซ่อนไว้แล้ว)', 'Close reports (already hidden)') : t('ไม่มีปัญหา ยกเลิกรายงาน', 'No problem, dismiss reports')}
        </button>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/** ข้อพิพาท: รับเรื่อง / คืนเงิน (บันทึกยอดและเลขอ้างอิงการโอน) / ปิดเรื่องไม่คืนเงิน */
/** ผู้แจ้งยังมีบัญชี → แนบสลิปโอนคืน (ลูกค้าได้สลิปในแชต) · บัญชีถูกลบแล้ว → ไม่มีแชตให้ส่ง ใช้เลขอ้างอิงแทน */
export function DisputeActions({ id, status, maxRefund, userId }: { id: number; status: string; maxRefund: number; userId: string | null }) {
  const { sb, busy: saving, err, setErr, rpc } = useAct();
  const [uploading, setUploading] = useState(false);
  const busy = saving || uploading;
  const [slip, setSlip] = useState<File | null>(null);
  const [mode, setMode] = useState<'' | 'refund' | 'close'>('');
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState(String(maxRefund));
  const [ref, setRef] = useState('');

  const refund = async () => {
    const n = Number(amount);
    if (!(n > 0) || n > maxRefund) return setErr(`ยอดคืนต้องอยู่ระหว่าง 1–${maxRefund} บาท`);
    if (!window.confirm(`ยืนยันว่าโอนคืน ${n} บาทแล้ว? ผู้ใช้จะได้รับข้อความแจ้งทันที`)) return;
    let p_refund_slip: string | undefined;
    if (userId) {
      if (!slip) return setErr('แนบสลิปที่โอนคืนลูกค้าก่อน');
      setUploading(true); setErr('');
      try { p_refund_slip = await uploadChatFile(sb, userId, slip, 'staff'); } catch (e) { return setErr(sendErrText(e, 'th')); } finally { setUploading(false); }
    }
    await rpc('admin_update_dispute', { p_id: id, p_status: 'refunded', p_note: note, p_refund_amount: n, ...(p_refund_slip ? { p_refund_slip } : { p_refund_ref: ref }) });
  };

  return (
    <div className="case-act">
      <div className="adm-act">
        {status === 'open' && <button className="btn sec" disabled={busy} onClick={() => rpc('admin_update_dispute', { p_id: id, p_status: 'investigating', p_note: '' })}>รับเรื่อง</button>}
        {maxRefund > 0 && <button className={`btn ${mode === 'refund' ? '' : 'sec'}`} onClick={() => { setMode('refund'); setErr(''); }}>คืนเงิน</button>}
        <button className={`btn ${mode === 'close' ? '' : 'sec'}`} onClick={() => { setMode('close'); setErr(''); }}>ปิดเรื่อง ไม่คืนเงิน</button>
      </div>
      {mode === 'refund' && (
        <div className="case-form">
          <p className="note" style={{ marginTop: 0 }}>โอนคืนลูกค้าผ่านแอปธนาคารก่อน แล้วแนบสลิปใบที่โอนคืน</p>
          <label htmlFor={`ra${id}`}>ยอดที่คืน (บาท)</label>
          <input id={`ra${id}`} type="number" min={1} max={maxRefund} value={amount} onChange={(e) => setAmount(e.target.value)} />
          {userId ? <div className="refund-slip">
            <label>สลิปที่โอนคืนลูกค้า</label>
            {slip && <FilePreview file={slip} disabled={busy} onRemove={() => setSlip(null)} />}
            <FilePicker file={slip} disabled={busy} label={slip ? 'เปลี่ยนสลิป' : 'แนบสลิปโอนคืน'} onChange={(f) => { setSlip(f); setErr(''); }} />
            <p className="note">ลูกค้าจะได้รับสลิปนี้ในแชตทันทีที่บันทึก</p>
          </div> : <>
            <label htmlFor={`rr${id}`}>เลขอ้างอิงการโอน (บัญชีผู้แจ้งถูกลบแล้ว ส่งสลิปให้ไม่ได้)</label>
            <input id={`rr${id}`} maxLength={100} value={ref} onChange={(e) => setRef(e.target.value)} />
          </>}
          <label htmlFor={`rn${id}`} style={{ marginTop: 8 }}>ข้อความถึงผู้ใช้ (ถ้ามี)</label>
          <input id={`rn${id}`} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn" style={{ marginTop: 8 }} disabled={busy || (userId ? !slip : !ref.trim())} onClick={refund}>{busy ? 'กำลังบันทึก...' : 'บันทึกว่าคืนเงินแล้ว'}</button>
        </div>
      )}
      {mode === 'close' && (
        <div className="case-form">
          <label htmlFor={`cn${id}`}>เหตุผล (ผู้ใช้จะเห็น)</label>
          <input id={`cn${id}`} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ตรวจแล้วเจ้าของหอติดต่อกลับแล้วตามเวลา" />
          <button className="btn" style={{ marginTop: 8 }} disabled={busy || !note.trim()} onClick={() => rpc('admin_update_dispute', { p_id: id, p_status: 'closed', p_note: note })}>ปิดเรื่อง</button>
        </div>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/** PDPA: ส่งออกข้อมูลทั้งหมดของผู้ใช้เป็นไฟล์ / ลบข้อมูลทั้งหมดตามคำขอเจ้าของ */
export function PdpaUserTools({ userId, email, isAdmin, isSelf }: { userId: string; email: string; isAdmin: boolean; isSelf: boolean }) {
  const { sb, busy, err, setErr } = useAct();
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [del, setDel] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState('');
  const [deleted, setDeleted] = useState(false);

  const exportData = async () => {
    setWorking(true); setErr(''); setDone('');
    const { data, error } = await sb.rpc('admin_export_user', { p_user: userId });
    setWorking(false);
    if (error) return setErr(errText(error));
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `horpak-data-${email.replace(/[^a-z0-9]+/gi, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setDone('ดาวน์โหลดไฟล์แล้ว ส่งให้เจ้าของข้อมูลทางอีเมลที่เขาใช้สมัคร');
  };

  const deleteAll = async () => {
    setWorking(true); setErr('');
    const { data, error } = await sb.functions.invoke('pdpa', { body: { action: 'delete_user', user_id: userId, confirm_email: confirm } });
    setWorking(false);
    if (error) {
      let msg = error.message;
      try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg; } catch { /* ใช้ข้อความเดิม */ }
      return setErr(errText({ message: msg }));
    }
    setDeleted(true);
    setDone(`ลบแล้ว: ไฟล์ ${data.files} ไฟล์, ประกาศ ${data.posts}, คำขอ ${data.requests} · รายการเงิน ${data.payments_kept_anonymous} รายการเก็บไว้ทำบัญชีโดยไม่ระบุตัวตน`);
    await refreshAll().catch(() => {}); router.refresh();
  };

  // ลบบัญชีแล้วไม่มีอะไรให้ทำต่อ · ส่งออกแล้วยังต้องกดลบต่อได้
  if (deleted) return <div className="okmsg">{done}</div>;
  return (
    <div className="case-act">
      {done && <div className="okmsg" role="status">{done}</div>}
      <div className="adm-act">
        <button className="btn sec" disabled={busy || working} onClick={exportData}>{working && !del ? 'กำลังเตรียมไฟล์...' : 'ส่งออกข้อมูล (JSON)'}</button>
        {!isAdmin && !isSelf && <button className="btn sec" onClick={() => setDel(!del)}>ลบข้อมูลทั้งหมด</button>}
      </div>
      {del && (
        <div className="case-form alert red">
          <b>ลบถาวร กู้คืนไม่ได้</b><br />
          จะลบบัญชี โปรไฟล์ ประกาศ รูป คำขอ รีวิว ข้อความ และไฟล์ยืนยันตัวตน · รายการเงินเก็บไว้ทำบัญชีแต่ไม่ระบุตัวตน
          <label htmlFor={`dc${userId}`} style={{ marginTop: 8, color: 'inherit' }}>พิมพ์อีเมล <b>{email}</b> เพื่อยืนยัน</label>
          <input id={`dc${userId}`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          <button className="btn" style={{ marginTop: 8, background: '#c62828' }} disabled={working || confirm.trim().toLowerCase() !== email.toLowerCase()} onClick={deleteAll}>
            {working ? 'กำลังลบ...' : 'ลบข้อมูลทั้งหมดของผู้ใช้นี้'}
          </button>
        </div>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/** ลบไฟล์ยืนยันตัวตนที่เก็บไว้ (รูปคู่บัตร / เอกสารแนบ) · บันทึกในประวัติแอดมิน */
export function DeleteVerifyFile({ id, path, which }: { id: number; path: string; which: 'selfie' | 'card' | 'doc' }) {
  const { sb, busy, err, setErr, rpc } = useAct();
  const label = which === 'selfie' ? 'รูปคู่บัตร' : which === 'card' ? 'รูปหน้าบัตร' : 'เอกสารแนบ';
  const go = async () => {
    if (!window.confirm(`ลบ${label}นี้ถาวร? กู้คืนไม่ได้`)) return;
    setErr('');
    const log = await sb.rpc('admin_open_file', { p_bucket: 'id-verification', p_path: path, p_purpose: `ลบ${label} #${id}` });
    if (log.error) return setErr(errText(log.error));
    const rm = await sb.storage.from('id-verification').remove([path]);
    if (rm.error) return setErr(errText(rm.error));
    await rpc('admin_clear_verification_file', { p_id: id, p_which: which });
  };
  return <span><button type="button" className="btn sec" disabled={busy} onClick={go}>ลบ{label}</button>{err && <span className="err">{err}</span>}</span>;
}

type EditP = { nickname: string | null; phone: string | null; line_id: string | null; dorm_name: string | null; account_type: string | null; verified_name: string | null };

/** แอดมินแก้ข้อมูลผู้ใช้ (รวมชื่อตามบัตร) · ฐานข้อมูลบันทึกค่าเดิม → ค่าใหม่ทุกช่องที่เปลี่ยน */
export function AdminProfileEdit({ userId, p }: { userId: string; p: EditP }) {
  const { sb, busy, err, setErr } = useAct();
  const router = useRouter();
  const init = { nickname: p.nickname ?? '', phone: p.phone ?? '', line_id: p.line_id ?? '', dorm_name: p.dorm_name ?? '', account_type: p.account_type ?? '', verified_name: p.verified_name ?? '' };
  const [v, setV] = useState(init);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const changed = (Object.keys(init) as (keyof typeof init)[]).filter((k) => v[k].trim() !== init[k]);
  const set = (k: keyof typeof init) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setV({ ...v, [k]: e.target.value }); setDone(false); setErr(''); };

  const save = async () => {
    if (!changed.length) return;
    if (changed.includes('verified_name') && !window.confirm('แก้ชื่อตามบัตร? ชื่อผู้ลงประกาศในทุกประกาศของคนนี้จะเปลี่ยนตาม ตรวจกับรูปบัตรให้แน่ใจก่อน')) return;
    setSaving(true); setErr('');
    const patch: Record<string, string | null> = {};
    for (const k of changed) patch[k] = v[k].trim() || null;
    if (patch.phone) patch.phone = patch.phone.replace(/[^0-9]/g, '');
    const { error } = await sb.from('profiles').update(patch).eq('id', userId);
    setSaving(false);
    if (error) return setErr(errText(error));
    setDone(true); setOpen(false);
    await refreshAll().catch(() => {}); router.refresh();
  };

  if (!open) return <div className="adm-act">{done && <span className="okmsg">บันทึกแล้ว</span>}<button className="btn sec" onClick={() => setOpen(true)}>แก้ไขข้อมูล</button></div>;
  return (
    <div className="case-form" style={{ width: '100%' }}>
      <div className="grid2" style={{ marginBottom: 0 }}>
        <div><label htmlFor="e-vn">ชื่อตามบัตร</label><input id="e-vn" maxLength={120} value={v.verified_name} onChange={set('verified_name')} /></div>
        <div><label htmlFor="e-nn">ชื่อเล่น</label><input id="e-nn" maxLength={120} value={v.nickname} onChange={set('nickname')} /></div>
        <div><label htmlFor="e-ph">เบอร์โทร</label><input id="e-ph" type="tel" maxLength={15} value={v.phone} onChange={set('phone')} /></div>
        <div><label htmlFor="e-li">LINE ID</label><input id="e-li" maxLength={50} value={v.line_id} onChange={set('line_id')} /></div>
        <div><label htmlFor="e-dn">ชื่อหอ</label><input id="e-dn" maxLength={120} value={v.dorm_name} onChange={set('dorm_name')} /></div>
        <div><label htmlFor="e-at">ประเภทบัญชี</label>
          <select id="e-at" value={v.account_type} onChange={set('account_type')}>
            <option value="">ไม่ระบุ</option><option value="seeker">หาห้อง</option><option value="owner">เจ้าของหอ/บ้านเช่า</option><option value="resale">ขายต่อสัญญา</option>
          </select></div>
      </div>
      <p className="note">ทุกช่องที่แก้จะถูกบันทึกว่าแอดมินคนไหนแก้ ค่าเดิมคืออะไร</p>
      {err && <div className="err">{err}</div>}
      <div className="adm-act" style={{ marginTop: 6 }}>
        <button className="btn" disabled={busy || saving || !changed.length} onClick={save}>{saving ? 'กำลังบันทึก...' : `บันทึก${changed.length ? ` (${changed.length} ช่อง)` : ''}`}</button>
        <button className="btn sec" onClick={() => { setV(init); setOpen(false); }}>ยกเลิก</button>
      </div>
    </div>
  );
}
