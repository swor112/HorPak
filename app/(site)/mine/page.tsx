import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { baht, bookingFee, fmtTime, pct, type Post, type RequestRow, type Room, type Settings } from '@/lib/db';
import BookingPay from '@/components/site/BookingPay';

export const dynamic = 'force-dynamic';

type Row = RequestRow & { rooms: Room & { posts: Pick<Post, 'id' | 'kind' | 'dorm_name'> } };

/** การจองของฉัน: ชำระค่าจองที่ค้าง · ดูรหัสการจอง · ขอคืนเงิน */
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
  const active = rows.filter((r) => r.status === 'stpay').length;

  const pill = (r: Row) => ({
    wait: <span className="pill">วิธีจองแบบเก่า ปิดแล้ว จองใหม่ได้</span>,
    stpay: <span className="pill lockp">ล็อกห้องไว้ให้ ชำระค่าจองภายใน {r.student_deadline && fmtTime(r.student_deadline)}</span>,
    open: <span className="pill resv">ติดจอง · กด &quot;ดูห้อง&quot; เพื่อดูเบอร์และ LINE เจ้าของโพสต์</span>,
    expired: <span className="pill">{r.discount_code ? 'ห้องไม่ว่างแล้ว · คืนค่าจองเต็มจำนวน' : r.expire_reason === 'student' ? 'ไม่ได้ชำระค่าจองทันเวลา' : r.expire_reason === 'system' ? 'เว็บเปลี่ยนวิธีจอง จองใหม่ได้' : 'ประกาศปิดแล้ว'}</span>,
    cancelled: <span className="pill">ยกเลิกแล้ว ({r.cancel_reason})</span>,
  })[r.status];

  return (
    <div className="wrap form">
      <h1>การจองของฉัน</h1>
      <p className="note" style={{ marginBottom: 16 }}>
        ค่าจอง {pct(s.booking_rate)}% ของค่าห้อง (หรือมูลค่าสัญญา) ใช้ลดค่าห้องได้ · ห้องเต็ม ผิดพลาด หรือไม่พอใจ ขอคืนได้เต็มจำนวน
        · จองค้างชำระได้พร้อมกัน {s.max_active_requests} ห้อง ตอนนี้ <b style={{ color: 'var(--ink)' }}>{active}</b> ห้อง
      </p>
      <div className="box">
        {rows.length === 0 && <p className="note">ยังไม่ได้จองห้องไหน <Link href="/">ไปดูห้อง</Link></p>}
        {rows.map((r) => {
          const post = r.rooms.posts;
          return (
            <div className="ord" key={r.id} style={{ display: 'block' }}>
              <div><b>{post.dorm_name} ห้อง {r.rooms.room_no}</b> · {r.rooms.is_air ? 'แอร์' : 'พัดลม'}<br />
                <span className="note">จองเมื่อ {fmtTime(r.created_at)}, ย้ายเข้า {r.move_month}{r.student_fee ? ` · ค่าจอง ${baht(r.student_fee)} บาท` : ''}</span><br />{pill(r)}
                {r.discount_code && r.status === 'open' && <div className="note" style={{ marginTop: 4 }}>รหัสการจอง <b style={{ color: 'var(--ink)' }}>{r.discount_code}</b> แจ้งเจ้าของหอเพื่อลดค่าห้อง {baht(r.student_fee)} บาท</div>}
              </div>
              {r.status === 'stpay' && r.student_deadline && (
                <BookingPay requestId={r.id} uid={user.id} deadline={r.student_deadline} resale={post.kind === 'resale'}
                  amount={r.student_fee ?? bookingFee(s, post, r.rooms)} pending={pendingReq.has(r.id)} />
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <Link className={r.status === 'open' ? 'btn' : 'btn sec'} href={`/p/${post.id}?room=${r.room_id}`}>{r.status === 'open' ? 'ดูเบอร์และ LINE เจ้าของโพสต์' : 'ดูห้อง'}</Link>
                {r.discount_code && <Link className="btn sec" href={`/p/${post.id}?room=${r.room_id}#reviews`}>★ รีวิวหอนี้</Link>}
                {r.discount_code && <Link className="btn sec" href="/support">มีปัญหา / ขอคืนเงิน</Link>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
