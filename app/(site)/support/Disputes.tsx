'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { baht, errText, fmtTime } from '@/lib/db';
import { DISPUTE_KINDS, DISPUTE_STATUS, PAY_KIND, type DisputeKind } from '@/lib/moderation';

type Pay = { id: number; kind: keyof typeof PAY_KIND; amount: number; ref: string; reviewed_at: string; refunded_amount: number };
type Disp = { id: number; payment_id: number | null; kind: DisputeKind; status: keyof typeof DISPUTE_STATUS; detail: string; admin_note: string | null; refund_amount: number | null; created_at: string };

/** แจ้งปัญหาการชำระเงิน / ขอเงินคืน: เลือกรายการที่จ่ายแล้ว → เล่าปัญหา → ทีมงานตัดสินและแจ้งผลทางข้อความ */
export default function Disputes({ uid, preselect }: { uid: string; preselect: number | null }) {
  const sb = useMemo(() => createClient(), []);
  const [pays, setPays] = useState<Pay[]>([]);
  const [disps, setDisps] = useState<Disp[]>([]);
  const [open, setOpen] = useState(preselect !== null);
  const [pay, setPay] = useState<number | ''>(preselect ?? '');
  const [kind, setKind] = useState<DisputeKind>('refund');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => {
    const since = new Date(Date.now() - 60 * 864e5).toISOString();
    const [{ data: p }, { data: d }] = await Promise.all([
      sb.from('payments').select('id,kind,amount,ref,reviewed_at,refunded_amount').eq('payer_id', uid).eq('status', 'approved').gte('reviewed_at', since).order('reviewed_at', { ascending: false }),
      sb.from('disputes').select('id,payment_id,kind,status,detail,admin_note,refund_amount,created_at').eq('opened_by', uid).order('created_at', { ascending: false }),
    ]);
    setPays((p ?? []) as Pay[]);
    setDisps((d ?? []) as Disp[]);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const active = new Set(disps.filter((d) => d.status === 'open' || d.status === 'investigating').map((d) => d.payment_id));
  const payLabel = (p: Pay) => `${PAY_KIND[p.kind]} ${baht(p.amount)} บาท · ${fmtTime(p.reviewed_at)} · ${p.ref}`;

  const send = async () => {
    if (!pay) return setErr('เลือกรายการที่มีปัญหาก่อน');
    if (!detail.trim()) return setErr('เล่ารายละเอียดให้ทีมงานฟังก่อน');
    setBusy(true); setErr('');
    const { error } = await sb.rpc('open_dispute', { p_payment_id: pay, p_kind: kind, p_detail: detail });
    setBusy(false);
    if (error) return setErr(errText(error));
    setOpen(false); setDetail(''); setPay('');
    await load();
  };

  if (!pays.length && !disps.length) return null;
  return (
    <div className="box">
      <h2>ปัญหาการชำระเงิน / ขอเงินคืน</h2>
      {disps.map((d) => (
        <div className="adm-row" key={d.id}>
          <div>
            <b>เรื่องที่ {d.id}</b> · {DISPUTE_KINDS[d.kind]} <span className={`pill ${d.status === 'refunded' ? 'ok' : d.status === 'closed' ? '' : 'lockp'}`}>{DISPUTE_STATUS[d.status]}</span><br />
            <span className="note">แจ้งเมื่อ {fmtTime(d.created_at)}{d.refund_amount ? ` · คืนเงิน ${baht(d.refund_amount)} บาท` : ''}</span>
            {d.admin_note && <div className="note">ทีมงาน: {d.admin_note}</div>}
          </div>
        </div>
      ))}
      {!open ? (
        pays.length > 0 && <button type="button" className="btn sec" style={{ marginTop: 10 }} onClick={() => setOpen(true)}>แจ้งปัญหาใหม่</button>
      ) : (
        <div style={{ marginTop: 10 }}>
          <label htmlFor="dpay">รายการที่มีปัญหา (60 วันล่าสุด)</label>
          <select id="dpay" value={pay} onChange={(e) => setPay(e.target.value ? Number(e.target.value) : '')}>
            <option value="">เลือกรายการ</option>
            {pays.map((p) => <option key={p.id} value={p.id} disabled={active.has(p.id)}>{payLabel(p)}{active.has(p.id) ? ' (กำลังดำเนินการ)' : ''}</option>)}
          </select>
          <label htmlFor="dkind" style={{ marginTop: 10 }}>เรื่องที่แจ้ง</label>
          <select id="dkind" value={kind} onChange={(e) => setKind(e.target.value as DisputeKind)}>
            {Object.entries(DISPUTE_KINDS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
          <label htmlFor="ddetail" style={{ marginTop: 10 }}>เกิดอะไรขึ้น</label>
          <textarea id="ddetail" rows={4} maxLength={2000} value={detail} onChange={(e) => setDetail(e.target.value)}
            placeholder="เช่น โทรหาเจ้าของหอ 3 วันแล้วไม่รับสาย / ไปดูห้องแล้วไม่ตรงกับรูป" />
          <p className="note">ถ้าขอเงินคืน ใส่เลขบัญชีหรือพร้อมเพย์สำหรับรับเงินคืนในข้อความด้านล่างได้ ทีมงานจะแจ้งผลในหน้านี้</p>
          {err && <div className="err">{err}</div>}
          <div className="adm-act" style={{ marginTop: 8 }}>
            <button type="button" className="btn" disabled={busy} onClick={send}>{busy ? 'กำลังส่ง...' : 'ส่งเรื่อง'}</button>
            <button type="button" className="btn sec" onClick={() => setOpen(false)}>ยกเลิก</button>
          </div>
        </div>
      )}
    </div>
  );
}
