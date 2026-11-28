import { notFound } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { baht, fmtTime } from '@/lib/db';
import { PaymentReview, VerifyReview } from './Review';

export const dynamic = 'force-dynamic';

const KIND_TH: Record<string, string> = { owner_cycle: 'เจ้าของหอ · รอบ 30 วัน', resale_fee: 'ขายต่อสัญญา · 2%', student_fee: 'นักศึกษา · 1.5%' };

/** หน้าแอดมิน: ตรวจตัวตน, ตรวจสลิป, เหตุผลการยกเลิก (เข้าได้เฉพาะ role = admin) */
export default async function AdminPage() {
  const { sb, profile } = await getMe();
  if (profile?.role !== 'admin') notFound();

  const [{ data: vs }, { data: ps }, { data: cancels }] = await Promise.all([
    sb.from('verifications').select('*').eq('status', 'pending').order('submitted_at'),
    sb.from('payments').select('*').eq('status', 'pending').order('created_at'),
    sb.from('requests').select('cancel_reason').eq('status', 'cancelled'),
  ]);
  const sign = async (bucket: string, path: string | null) =>
    path ? (await sb.storage.from(bucket).createSignedUrl(path, 600)).data?.signedUrl ?? null : null;
  const verifs = await Promise.all((vs ?? []).map(async (v) => ({ v, selfie: await sign('id-verification', v.selfie_path), doc: await sign('id-verification', v.doc_path) })));
  const pays = await Promise.all((ps ?? []).map(async (p) => ({ p, slip: await sign('slips', p.slip_path) })));
  const cnt: Record<string, number> = {};
  (cancels ?? []).forEach((c) => { const k = c.cancel_reason ?? '-'; cnt[k] = (cnt[k] ?? 0) + 1; });

  return (
    <div className="wrap form">
      <div className="crumb">หน้าแรก › แอดมิน</div>
      <h1>หน้าแอดมิน</h1>
      <p className="note" style={{ marginBottom: 16 }}>ลิงก์รูปใช้ได้ 10 นาที · รูปบัตรถูกลบทันทีหลังกดอนุมัติหรือไม่ผ่าน</p>

      <div className="box adm"><h2>รอตรวจตัวตน ({verifs.length})</h2>
        {verifs.length === 0 && <p className="note">ไม่มีรายการรอตรวจ</p>}
        {verifs.map(({ v, selfie, doc }) => (
          <div className="ord" key={v.id} style={{ display: 'block' }}>
            <b>{v.full_name}</b> · {v.kind === 'resale' ? 'ปล่อยต่อสัญญา' : 'เจ้าของหอพัก'}<br />
            <span className="note">โทร {v.phone} · LINE {v.line_id} · ส่งเมื่อ {fmtTime(v.submitted_at)}</span>
            <div className="imgs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {selfie ? <a href={selfie} target="_blank" rel="noopener noreferrer"><img src={selfie} alt="รูปคู่บัตร" /></a> : <span className="note">ไม่มีรูป</span>}
              {doc && <a href={doc} target="_blank" rel="noopener noreferrer" className="btn sec">เปิดเอกสารแนบ</a>}
            </div>
            <b style={{ fontSize: 14 }}>เช็กก่อนอนุมัติ</b>
            <ul><li>หน้าคนในรูปตรงกับรูปบนบัตร</li><li>เห็นรหัส <b>{v.code}</b> ในรูป</li><li>ชื่อบนบัตรตรงกับ &quot;{v.full_name}&quot;</li><li>บัตรยังไม่หมดอายุ</li></ul>
            <VerifyReview id={v.id} selfiePath={v.selfie_path} />
          </div>
        ))}
      </div>

      <div className="box adm"><h2>รอตรวจสลิป ({pays.length})</h2>
        {pays.length === 0 && <p className="note">ไม่มีสลิปรอตรวจ</p>}
        {pays.map(({ p, slip }) => (
          <div className="ord" key={p.id} style={{ display: 'block' }}>
            <b>{baht(p.amount)} บาท</b> · {KIND_TH[p.kind]} · เลขอ้างอิง {p.ref}<br />
            <span className="note">ส่งเมื่อ {fmtTime(p.created_at)} · เช็กในแอปธนาคารว่ามียอดนี้เข้าจริง</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="imgs">{slip && <a href={slip} target="_blank" rel="noopener noreferrer"><img src={slip} alt="สลิป" /></a>}</div>
            <PaymentReview id={p.id} />
          </div>
        ))}
      </div>

      <div className="box"><h2>เหตุผลที่นักศึกษายกเลิกคำขอ</h2>
        {Object.keys(cnt).length === 0 ? <p className="note">ยังไม่มีการยกเลิก</p> : (
          <table className="ex"><tbody><tr><th>เหตุผล</th><th>ครั้ง</th></tr>
            {Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, n]) => <tr key={k}><td>{k}</td><td>{n}</td></tr>)}</tbody></table>
        )}
      </div>
    </div>
  );
}
