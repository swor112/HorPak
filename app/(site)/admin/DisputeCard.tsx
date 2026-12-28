import Link from 'next/link';
import type { KINDS } from '@/lib/config';
import { baht, fmtTime } from '@/lib/db';
import { DISPUTE_KINDS, DISPUTE_STATUS, PAY_KIND, REFUND_BANKS, REFUND_REASONS, isRefundBank, isRefundReason } from '@/lib/moderation';
import { DisputeActions } from './Cases';
import SecureFile from './SecureFile';
import ChatFile from '@/components/site/ChatFile';

type Pay = { id: number; kind: keyof typeof PAY_KIND; amount: number; ref: string; slip_path: string; slip_purged_at: string | null; refunded_amount: number; reviewed_at: string; post_id: number | null;
  requests: { nickname: string; discount_code: string | null; rooms: { room_no: string; posts: { id: number; kind: keyof typeof KINDS; dorm_name: string; poster_name: string } | null } | null } | null };
export type AdminDispute = { id: number; kind: keyof typeof DISPUTE_KINDS; status: keyof typeof DISPUTE_STATUS; detail: string; admin_note: string | null; refund_amount: number | null; refund_ref: string | null; refund_reason: string | null; refund_bank?: string | null; refund_account?: string | null; refund_name?: string | null; refund_slip?: string | null; opened_by: string | null; created_at: string; payments: Pay | null };
type Who = { nickname: string | null; verified_name: string | null; phone: string | null; line_id: string | null };

/** ข้อพิพาท 1 เรื่องในหน้าแอดมิน */
export default function DisputeCard({ d, who }: { d: AdminDispute; who: Who | null }) {
  const pay = d.payments; const req = pay?.requests; const post = req?.rooms?.posts;
  const active = d.status === 'open' || d.status === 'investigating';
  const detail = d.detail !== '-' ? d.detail : '';
  return (
    <article className="dsp">
      <div className="dsp-h">
        <b>เรื่องที่ {d.id} · {DISPUTE_KINDS[d.kind]}</b>
        <span className={`pill ${d.status === 'refunded' ? 'ok' : d.status === 'closed' ? '' : 'lockp'}`}>{DISPUTE_STATUS[d.status]}</span>
        <span className="note">แจ้งเมื่อ {fmtTime(d.created_at)}</span>
      </div>
      {(d.kind === 'refund' || detail) && <div className="dsp-msg">
        {d.kind === 'refund' && <div><b>เหตุผลที่ขอคืน:</b> {isRefundReason(d.refund_reason) ? REFUND_REASONS[d.refund_reason] : 'ไม่ได้ระบุ (แจ้งก่อนมีช่องเหตุผล)'}</div>}
        {detail && <><b>ข้อความจากผู้แจ้ง</b><p>{detail}</p></>}
      </div>}
      <dl>
        <dt>ผู้แจ้ง</dt><dd>{who ? who.verified_name ?? who.nickname ?? '-' : 'บัญชีถูกลบแล้ว'}</dd>
        {who && <><dt>ติดต่อ</dt><dd>โทร {who.phone ?? '-'} · LINE {who.line_id ?? '-'}</dd></>}
        {req?.discount_code && <><dt>รหัสการจอง</dt><dd><Link href={`/admin?tab=bookings&q=${req.discount_code}`}><b>{req.discount_code}</b></Link> · ชื่อผู้จอง {req.nickname}</dd></>}
        {post && <><dt>ประกาศ</dt><dd><Link href={`/p/${post.id}`}>{post.dorm_name}</Link> {post.kind === 'house' ? 'หลัง' : 'ห้อง'} {req?.rooms?.room_no} · ผู้ลงประกาศ {post.poster_name}</dd></>}
        {pay ? <>
          <dt>ยอดที่ชำระ</dt><dd><b>{baht(pay.amount)} บาท</b> ({PAY_KIND[pay.kind]}){pay.refunded_amount > 0 && ` · คืนไปแล้ว ${baht(pay.refunded_amount)} บาท`}</dd>
          <dt>ชำระเมื่อ</dt><dd>{fmtTime(pay.reviewed_at)}</dd>
          <dt>เลขสลิปลูกค้า</dt><dd>{pay.ref}</dd>
        </> : <><dt>การชำระ</dt><dd>ไม่พบรายการชำระ</dd></>}
        {d.kind === 'refund' && <><dt>โอนคืนเข้า</dt><dd>{d.refund_account
          ? <>{isRefundBank(d.refund_bank) ? REFUND_BANKS[d.refund_bank] : d.refund_bank} <b className="dsp-acc">{d.refund_account}</b><br />ชื่อบัญชี {d.refund_name}</>
          : active ? 'ลูกค้ายังไม่ได้ให้เลขบัญชี ถามทางแชตได้' : 'ไม่มีข้อมูล หรือลบแล้วตามกำหนด'}</dd></>}
        {d.refund_ref && <><dt>เลขอ้างอิงคืนเงิน</dt><dd>{d.refund_ref}</dd></>}
        {d.refund_slip && <><dt>สลิปโอนคืน</dt><dd><ChatFile path={d.refund_slip} /></dd></>}
        {d.admin_note && <><dt>บันทึกทีมงาน</dt><dd>{d.admin_note}</dd></>}
      </dl>
      <div className="adm-act">
        {pay && !pay.slip_purged_at && <SecureFile bucket="slips" path={pay.slip_path} label="สลิป" purpose={`ตรวจข้อพิพาท #${d.id}`} />}
        {d.opened_by && <Link href={`/admin?tab=support&u=${d.opened_by}`}>เปิดแชตกับผู้แจ้ง</Link>}
      </div>
      {active && <DisputeActions userId={d.opened_by} id={d.id} status={d.status} maxRefund={pay ? pay.amount - pay.refunded_amount : 0} />}
    </article>
  );
}
