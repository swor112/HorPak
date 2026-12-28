'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { baht, errText, must } from '@/lib/db';
import { DISPUTE_EN, DSTATUS_EN, PAYKIND_EN, REFUND_BANK_EN, REFUND_REASON_EN, fmtTimeL } from '@/lib/i18n';
import { useT } from '@/components/site/LangProvider';
import ChatFile from '@/components/site/ChatFile';
import { useFirstLoad } from '@/components/site/FirstLoad';
import { DISPUTE_KINDS, DISPUTE_STATUS, PAY_KIND, REFUND_BANKS, REFUND_REASONS, accountDigits, disputeFormError, isRefundBank, isRefundReason, refundAccountError, type DisputeKind, type RefundReason } from '@/lib/moderation';

type Pay = { id: number; kind: keyof typeof PAY_KIND; amount: number; ref: string; reviewed_at: string; refunded_amount: number };
type Disp = { id: number; payment_id: number | null; kind: DisputeKind; status: keyof typeof DISPUTE_STATUS; detail: string; admin_note: string | null; refund_amount: number | null; refund_reason: string | null; refund_bank: string | null; refund_account: string | null; refund_slip: string | null; created_at: string };

/** แจ้งปัญหาการชำระเงิน / ขอเงินคืน: เลือกรายการที่จ่ายแล้ว → เล่าปัญหา → ทีมงานตัดสินและแจ้งผลทางข้อความ */
export default function Disputes({ uid, preselect }: { uid: string; preselect: number | null }) {
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const en = lang === 'en';
  const fmtTime = (x: string) => fmtTimeL(lang, x);
  const [pays, setPays] = useState<Pay[]>([]);
  const [disps, setDisps] = useState<Disp[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(preselect !== null);
  const [pay, setPay] = useState<number | ''>(preselect ?? '');
  const [kind, setKind] = useState<DisputeKind>('refund');
  const [reason, setReason] = useState<RefundReason | ''>('');
  const [detail, setDetail] = useState('');
  const [bank, setBank] = useState('');
  const [account, setAccount] = useState('');
  const [accName, setAccName] = useState('');
  const [hold, setHold] = useState(72);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => {
    const since = new Date(Date.now() - 60 * 864e5).toISOString();
    const [pr, dr, { data: st }] = await Promise.all([
      sb.from('payments').select('id,kind,amount,ref,reviewed_at,refunded_amount').eq('payer_id', uid).eq('status', 'approved').eq('is_test', false).gte('reviewed_at', since).order('reviewed_at', { ascending: false }),
      sb.from('disputes').select('id,payment_id,kind,status,detail,admin_note,refund_amount,refund_reason,refund_bank,refund_account,refund_slip,created_at').eq('opened_by', uid).order('created_at', { ascending: false }),
      sb.from('app_settings').select('reserve_hold_h').single(),
    ]);
    if (st?.reserve_hold_h) setHold(Number(st.reserve_hold_h));
    const list = (must(pr) ?? []) as Pay[];
    setPays(list);
    setDisps((must(dr) ?? []) as Disp[]);
    // ลิงก์มาจากรายการที่ขอผ่านฟอร์มไม่ได้แล้ว: ไม่เลือกรายการนั้นค้างไว้
    setPay((v) => (list.some((p) => p.id === v) ? v : ''));
    setLoaded(true);
  };
  const first = useFirstLoad(load, []);
  const lost = loaded && preselect !== null && !pays.some((p) => p.id === preselect);
  // มาจากปุ่ม "ขอคืนเงิน": เลื่อนลงมาที่ฟอร์ม (ฟอร์มโหลดทีหลังหน้า จึงเลื่อนเองหลังโหลดเสร็จ)
  useEffect(() => {
    if (loaded && location.hash === '#refund') document.getElementById('refund')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loaded]);

  const active = new Set(disps.filter((d) => d.status === 'open' || d.status === 'investigating').map((d) => d.payment_id));
  const bankLabel = (b: string) => (isRefundBank(b) ? (en ? REFUND_BANK_EN[b] : REFUND_BANKS[b]) : b);
  const reasonLabel = (r: string | null) => (isRefundReason(r) ? (en ? REFUND_REASON_EN[r] : REFUND_REASONS[r]) : null);
  const refund = kind === 'refund';
  const otherReason = refund && reason === 'other';
  const payLabel = (p: Pay) => en ? `${PAYKIND_EN[p.kind]} ฿${baht(p.amount)} · ${fmtTime(p.reviewed_at)} · ${p.ref}` : `${PAY_KIND[p.kind]} ${baht(p.amount)} บาท · ${fmtTime(p.reviewed_at)} · ${p.ref}`;

  const send = async () => {
    if (!pay) return setErr(t('เลือกรายการที่มีปัญหาก่อน', 'Choose the payment first'));
    const bad = disputeFormError(kind, reason, detail);
    if (bad === 'reason') return setErr(t('เลือกเหตุผลที่ขอเงินคืนก่อน', 'Choose why you want a refund first'));
    if (bad === 'other') return setErr(t('เลือก "อื่นๆ" ต้องพิมพ์เหตุผลที่ขอเงินคืน', 'You chose "Other": type your reason for the refund'));
    if (bad === 'detail') return setErr(t('เล่ารายละเอียดให้ทีมงานฟังก่อน', 'Describe what happened first'));
    const badAcc = refund ? refundAccountError(bank, account, accName) : null;
    if (badAcc === 'bank') return setErr(t('เลือกธนาคารหรือพร้อมเพย์ที่ใช้รับเงินคืน', 'Choose the bank or PromptPay for your refund'));
    if (badAcc === 'account') return setErr(bank === 'promptpay' ? t('เลขพร้อมเพย์ต้องเป็นเบอร์โทร 10 หลัก หรือเลขบัตรประชาชน 13 หลัก', 'PromptPay must be a 10-digit phone number or 13-digit ID number') : t('เลขบัญชีต้องเป็นตัวเลข 10–15 หลัก', 'The account number must be 10–15 digits'));
    if (badAcc === 'name') return setErr(t('ใส่ชื่อบัญชีที่ใช้รับเงินคืน', 'Enter the account holder name'));
    setBusy(true); setErr('');
    const { error } = await sb.rpc('open_dispute', { p_payment_id: pay, p_kind: kind, p_detail: detail, p_reason: refund ? reason : null,
      ...(refund && { p_refund_to: { bank, account: accountDigits(account), name: accName.trim() } }) });
    setBusy(false);
    if (error) return setErr(errText(error, lang));
    setOpen(false); setDetail(''); setPay(''); setReason(''); setBank(''); setAccount(''); setAccName('');
    await load().catch((e) => setErr(errText(e, lang)));
  };

  if (first.err) return <div className="alert red" role="alert">{t('โหลดรายการชำระเงินไม่สำเร็จ', 'Could not load your payments')} · {first.err} <button type="button" className="linkbtn" onClick={first.retry}>{t('ลองใหม่', 'Try again')}</button></div>;
  if (!loaded || (!pays.length && !disps.length && !lost)) return null;
  return (
    <div className="box" id="refund">
      <h2>{t('ปัญหาการชำระเงิน / ขอเงินคืน', 'Payment problems / refunds')}</h2>
      {lost && <div className="alert">{t('รายการชำระนี้ขอคืนผ่านฟอร์มไม่ได้แล้ว (เกิน 60 วัน หรือเป็นรายการทดสอบ) พิมพ์บอกทีมงานในช่องข้อความด้านล่างได้เลย', 'This payment can no longer be refunded through the form (over 60 days old, or a test payment). Please message our team below.')}</div>}
      {disps.map((d) => (
        <div className="adm-row" key={d.id}>
          <div>
            <b>{t('เรื่องที่', 'Case')} {d.id}</b> · {en ? DISPUTE_EN[d.kind] : DISPUTE_KINDS[d.kind]} <span className={`pill ${d.status === 'refunded' ? 'ok' : d.status === 'closed' ? '' : 'lockp'}`}>{en ? DSTATUS_EN[d.status] : DISPUTE_STATUS[d.status]}</span><br />
            {reasonLabel(d.refund_reason) && <div className="note">{t('เหตุผล:', 'Reason:')} {reasonLabel(d.refund_reason)}</div>}
            {d.refund_bank && d.refund_account && <div className="note">{t('รับเงินคืนเข้า:', 'Refund to:')} {bankLabel(d.refund_bank)} {t('ลงท้าย', 'ending')} {d.refund_account.slice(-4)}</div>}
            <span className="note">{t('แจ้งเมื่อ', 'Opened')} {fmtTime(d.created_at)}{d.refund_amount ? t(` · คืนเงิน ${baht(d.refund_amount)} บาท`, ` · refunded ฿${baht(d.refund_amount)}`) : ''}</span>
            {d.refund_slip && <div><span className="note">{t('สลิปโอนคืน:', 'Refund slip:')}</span><ChatFile path={d.refund_slip} /></div>}
            {d.admin_note && <div className="note">{t('ทีมงาน:', 'Our team:')} {d.admin_note}</div>}
          </div>
        </div>
      ))}
      {err && !open && <div className="err">{err}</div>}
      {!pays.length ? null : !open ? (
        <button type="button" className="btn sec" style={{ marginTop: 10 }} onClick={() => setOpen(true)}>{t('แจ้งปัญหาใหม่', 'Report a new problem')}</button>
      ) : (
        <div style={{ marginTop: 10 }}>
          <label htmlFor="dpay">{t('รายการที่มีปัญหา (60 วันล่าสุด)', 'Payment with a problem (last 60 days)')}</label>
          <select id="dpay" value={pay} onChange={(e) => setPay(e.target.value ? Number(e.target.value) : '')}>
            <option value="">{t('เลือกรายการ', 'Choose a payment')}</option>
            {pays.map((p) => <option key={p.id} value={p.id} disabled={active.has(p.id)}>{payLabel(p)}{active.has(p.id) ? t(' (กำลังดำเนินการ)', ' (in progress)') : ''}</option>)}
          </select>
          <label htmlFor="dkind" style={{ marginTop: 10 }}>{t('เรื่องที่แจ้ง', 'Issue')}</label>
          <select id="dkind" value={kind} onChange={(e) => setKind(e.target.value as DisputeKind)}>
            {Object.entries(DISPUTE_KINDS).map(([k, n]) => <option key={k} value={k}>{en ? DISPUTE_EN[k as DisputeKind] : n}</option>)}
          </select>
          {refund && <>
            <label htmlFor="dreason" style={{ marginTop: 10 }}>{t('เหตุผลที่ขอเงินคืน', 'Why do you want a refund?')} <em>*</em></label>
            <select id="dreason" value={reason} required onChange={(e) => { setReason(isRefundReason(e.target.value) ? e.target.value : ''); setErr(''); }}>
              <option value="">{t('เลือกเหตุผล', 'Choose a reason')}</option>
              {(Object.keys(REFUND_REASONS) as RefundReason[]).map((k) => <option key={k} value={k}>{en ? REFUND_REASON_EN[k] : REFUND_REASONS[k]}</option>)}
            </select>
            <p className="note" style={{ marginTop: 4 }}>{t(`ค่าจองขอคืนได้ภายใน ${hold} ชม. หลังชำระ เลยกำหนดถือว่าตกลงเช่า · ยกเว้นห้องเต็มหรือไม่ว่างแล้ว หรือเจ้าของยกเลิกการจอง ขอคืนได้ภายใน 60 วัน`,
              `Booking fees can be refunded within ${hold} h of paying; after that the booking counts as accepted. Except if the room was taken or unavailable, or the owner cancelled: then you have 60 days.`)}</p>
          </>}
          <label htmlFor="ddetail" style={{ marginTop: 10 }}>
            {otherReason ? <>{t('ระบุเหตุผล', 'Your reason')} <em>*</em></> : refund ? t('รายละเอียดเพิ่มเติม (ไม่บังคับ)', 'More details (optional)') : t('เกิดอะไรขึ้น', 'What happened')}
          </label>
          <textarea id="ddetail" rows={4} maxLength={2000} value={detail} required={otherReason || !refund} onChange={(e) => setDetail(e.target.value)}
            placeholder={otherReason ? t('พิมพ์เหตุผลที่ขอเงินคืน', 'Type why you want a refund') : t('เช่น โทรหาเจ้าของหอ 3 วันแล้วไม่รับสาย / ไปดูห้องแล้วไม่ตรงกับรูป', 'e.g. the owner has not answered for 3 days / the room does not match the photos')} />
          {refund && <fieldset className="refund-to">
            <legend>{t('บัญชีสำหรับรับเงินคืน', 'Where to send your refund')}</legend>
            <label htmlFor="dbank">{t('ธนาคาร / พร้อมเพย์', 'Bank / PromptPay')} <em>*</em></label>
            <select id="dbank" value={bank} required onChange={(e) => { setBank(e.target.value); setErr(''); }}>
              <option value="">{t('เลือกช่องทาง', 'Choose')}</option>
              {Object.keys(REFUND_BANKS).map((k) => <option key={k} value={k}>{bankLabel(k)}</option>)}
            </select>
            <label htmlFor="dacc">{bank === 'promptpay' ? t('เลขพร้อมเพย์', 'PromptPay number') : t('เลขบัญชี', 'Account number')} <em>*</em></label>
            <input id="dacc" inputMode="numeric" autoComplete="off" maxLength={25} value={account} required onChange={(e) => setAccount(e.target.value)} />
            <label htmlFor="dname">{t('ชื่อบัญชี', 'Account holder name')} <em>*</em></label>
            <input id="dname" autoComplete="name" maxLength={100} value={accName} required onChange={(e) => setAccName(e.target.value)} />
            <p className="note">{t('ตรวจเลขให้ถูกก่อนส่ง เห็นได้แค่คุณกับทีมงาน และลบเมื่อครบ 180 วันหลังปิดเรื่อง', 'Check the number before you submit. Only you and our team can see it. It is deleted 180 days after the case closes.')}</p>
          </fieldset>}
          <p className="note">{t('ทีมงานจะแจ้งผลในหน้านี้', 'We will post the outcome on this page.')}</p>
          {err && <div className="err">{err}</div>}
          <div className="adm-act" style={{ marginTop: 8 }}>
            <button type="button" className="btn" disabled={busy || !pay || disputeFormError(kind, reason, detail) !== null || (refund && refundAccountError(bank, account, accName) !== null)} onClick={send}>{busy ? t('กำลังส่ง...', 'Sending...') : t('ส่งเรื่อง', 'Submit')}</button>
            <button type="button" className="btn sec" onClick={() => setOpen(false)}>{t('ยกเลิก', 'Cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
