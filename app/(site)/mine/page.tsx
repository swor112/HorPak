import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { fmtTime, studentFee, type Post, type RequestRow, type Room, type Settings } from '@/lib/db';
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
    wait: <span className="pill lockp">กันห้องไว้ให้แล้ว รอเจ้าของตอบถึง {r.owner_deadline && fmtTime(r.owner_deadline)}</span>,
    stpay: <span className="pill ok">ห้องยังว่าง ชำระได้ถึง {r.student_deadline && fmtTime(r.student_deadline)}</span>,
    open: <span className="pill ok">ติดต่อได้แล้ว</span>,
    expired: <span className="pill">{r.expire_reason === 'student' ? 'ไม่ได้ชำระทันเวลา' : r.expire_reason === 'closed' ? 'ประกาศปิดแล้ว' : 'เจ้าของไม่ตอบ คืนสิทธิ์แล้ว'}</span>,
    cancelled: <span className="pill">ยกเลิกแล้ว ({r.cancel_reason})</span>,
  })[r.status];

  return (
    <div className="wrap form">
      <h1>คำขอของฉัน</h1>
      <p className="note" style={{ marginBottom: 16 }}>ขอค้างไว้ได้พร้อมกัน {s.max_active_requests} ห้อง ตอนนี้ใช้ไป <b style={{ color: 'var(--ink)' }}>{active}</b> ห้อง ค่าบริการ {s.student_rate * 100}% ของค่าห้อง จ่ายหลังเจ้าของยืนยันว่าห้องยังว่าง</p>
      <div className="box">
        {rows.length === 0 && <p className="note">ยังไม่ได้ขอห้องไหน <Link href="/">ไปดูห้อง</Link></p>}
        {rows.map((r) => {
          const post = r.rooms.posts;
          return (
            <div className="ord" key={r.id} style={{ display: 'block' }}>
              <div><b>{post.dorm_name} ห้อง {r.rooms.room_no}</b> · {r.rooms.is_air ? 'แอร์' : 'พัดลม'}<br />
                <span className="note">ขอเมื่อ {fmtTime(r.created_at)}, ย้ายเข้า {r.move_month}</span><br />{pill(r)}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {r.status === 'stpay' && <PayBox kind="student_fee" target={r.id} uid={user.id} amount={r.student_fee ?? studentFee(s, post, r.rooms)} label="ชำระค่าบริการ" pending={pendingReq.has(r.id)} />}
                <Link className={r.discount_code ? 'btn' : 'btn sec'} href={`/p/${post.id}?room=${r.room_id}`}>{r.discount_code ? 'ดูเบอร์และ LINE' : 'ดูห้อง'}</Link>
                {r.discount_code && <Link className="btn sec" href="/support">มีปัญหา / ขอเงินคืน</Link>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
