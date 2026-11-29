import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { baht, fmtTime, studentFee, type Post, type RequestRow, type Room, type Settings } from '@/lib/db';
import PayBox from '@/components/site/PayBox';

export const dynamic = 'force-dynamic';

type Row = RequestRow & { rooms: Room & { posts: Pick<Post, 'id' | 'kind' | 'dorm_name'> } };

/** คำขอของฉัน (นักศึกษา) */
export default async function MinePage() {
  const { sb, user } = await getMe();
  if (!user) redirect('/login?next=/mine');
  const [{ data }, { data: st }, { data: pays }] = await Promise.all([
    sb.from('requests').select('*,rooms(*,posts(id,kind,dorm_name))').eq('student_id', user.id).order('created_at', { ascending: false }),
    sb.from('app_settings').select('*').single(),
    sb.from('payments').select('request_id').eq('payer_id', user.id).eq('status', 'pending'),
  ]);
  const s = st as Settings;
  const rows = (data ?? []) as unknown as Row[];
  const pendingReq = new Set((pays ?? []).map((x) => x.request_id));
  const active = rows.filter((r) => r.status === 'wait' || r.status === 'stpay').length;

  const pill = (r: Row) => ({
    wait: <span className="pill lockp">ล็อกไว้ให้คุณ · รอผู้ลงประกาศยืนยัน ถึง {r.owner_deadline && fmtTime(r.owner_deadline)}</span>,
    stpay: <span className="pill ok">ยืนยันแล้ว · ชำระภายใน {r.student_deadline && fmtTime(r.student_deadline)}</span>,
    open: <span className="pill ok">ติดต่อได้แล้ว</span>,
    expired: <span className="pill">{r.expire_reason === 'student' ? 'ไม่ได้ชำระในเวลา · หมดอายุ' : r.expire_reason === 'closed' ? 'ประกาศปิดแล้ว' : 'หมดเวลา · คืนสิทธิ์แล้ว'}</span>,
    cancelled: <span className="pill">คุณยกเลิกแล้ว · {r.cancel_reason}</span>,
  })[r.status];

  return (
    <div className="wrap form">
      <div className="crumb">หน้าแรก › คำขอของฉัน</div>
      <h1>คำขอของฉัน</h1>
      <p className="note" style={{ marginBottom: 16 }}>ขอติดต่อได้พร้อมกันสูงสุด {s.max_active_requests} ห้อง · ตอนนี้ใช้ไป <b style={{ color: 'var(--ink)' }}>{active}/{s.max_active_requests}</b> · ชำระค่าบริการ {s.student_rate * 100}% หลังผู้ลงประกาศยืนยันเท่านั้น</p>
      <div className="box">
        {rows.length === 0 && <p className="note">ยังไม่มีคำขอ เลือกห้องที่สนใจแล้วกด &quot;ขอติดต่อ&quot;</p>}
        {rows.map((r) => {
          const post = r.rooms.posts;
          return (
            <div className="ord" key={r.id} style={{ display: 'block' }}>
              <div><b>{post.dorm_name} ห้อง {r.rooms.room_no}</b> · {r.rooms.is_air ? 'แอร์' : 'พัดลม'}<br />
                <span className="note">ส่งคำขอ {fmtTime(r.created_at)} · ย้ายเข้า {r.move_month}</span><br />{pill(r)}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {r.status === 'stpay' && <PayBox kind="student_fee" target={r.id} uid={user.id} amount={r.student_fee ?? studentFee(s, post, r.rooms)} label="ชำระค่าบริการ" pending={pendingReq.has(r.id)} />}
                <Link className="btn sec" href={`/p/${post.id}?room=${r.room_id}`}>{r.discount_code ? 'ดูเบอร์และ LINE' : 'ดูประกาศ'}</Link>
              </div>
            </div>
          );
        })}
      </div>
      <p className="note">ค่าบริการ = {s.student_rate * 100}% ของ{' '}ค่าห้องต่อเดือน (หรือราคาขายต่อสัญญา) เช่น 3,000 บาท → {baht(Math.round(3000 * s.student_rate))} บาท</p>
    </div>
  );
}
