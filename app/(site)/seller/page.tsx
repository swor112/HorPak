import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { POST_SELECT, baht, fmtTime, pct, roomPrice, type Post, type RequestRow, type Settings } from '@/lib/db';
import RpcButton from '@/components/site/RpcButton';
import ContactReveal from '@/components/site/ContactReveal';
import RoomStatusControl from '@/components/site/RoomStatusControl';
import LineConnect from '@/components/site/LineConnect';

export const dynamic = 'force-dynamic';

/** จัดการประกาศ: แท็บเจ้าของหอพัก / ปล่อยต่อสัญญา */
export default async function SellerPage({ searchParams }: { searchParams: Promise<{ tab?: string; posted?: string; saved?: string }> }) {
  const { tab: tabParam, posted, saved } = await searchParams;
  const { sb, user, profile } = await getMe();
  if (!user || !profile) redirect('/login?next=/seller');

  const [{ data: postData }, { data: st }, { data: locked }] = await Promise.all([
    sb.from('posts').select(POST_SELECT).eq('owner_id', user.id).neq('status', 'closed').order('created_at', { ascending: false }),
    sb.from('app_settings').select('*').single(),
    sb.rpc('locked_room_ids'),
  ]);
  const s = st as Settings;
  const all = (postData ?? []) as unknown as Post[];
  const tab = tabParam === 'resale' || (!tabParam && all.length && all.every((p) => p.kind === 'resale')) ? 'resale' : 'owner';
  const posts = all.filter((p) => (tab === 'resale' ? p.kind === 'resale' : p.kind === 'rent'));
  const roomIds = posts.flatMap((p) => p.rooms.map((r) => r.id));
  const { data: reqData } = roomIds.length
    ? await sb.from('requests').select('*').in('room_id', roomIds).order('created_at', { ascending: false }).limit(50)
    : { data: [] };
  const reqs = (reqData ?? []) as RequestRow[];
  const lockedSet = new Set<number>((locked as number[] | null) ?? []);
  // ห้องที่ผู้จองชำระค่าจองแล้ว (open) — ห้องติดจอง
  const openBy = new Map(reqs.filter((r) => r.status === 'open').map((r) => [r.room_id, r]));
  const roomOf = (id: number) => { for (const p of posts) { const r = p.rooms.find((x) => x.id === id); if (r) return { p, r }; } return null; };
  const adminHidden = posts.filter((p) => p.admin_hidden);
  const paid = reqs.filter((r) => r.status === 'open');
  const warn = (k: 'rent' | 'resale') => reqs.some((r) => r.status === 'open' && roomOf(r.room_id)?.p.kind === k);

  return (
    <div className="wrap form">
      <h1>ประกาศของฉัน</h1>
      {profile.verified_name && <p className="note" style={{ margin: '0 0 12px' }}>{profile.verified_name}</p>}
      {posted && <div className="alert ok">ลงประกาศเรียบร้อย แสดงบนเว็บแล้ว</div>}
      {saved && <div className="alert ok">บันทึกการแก้ไขแล้ว</div>}
      <div className="dtabs">
        <Link href="/seller?tab=owner" className={tab === 'owner' ? 'on' : undefined}>เจ้าของหอพัก{tab !== 'owner' && warn('rent') && <span className="cnt-b red">!</span>}</Link>
        <Link href="/seller?tab=resale" className={tab === 'resale' ? 'on' : undefined}>ปล่อยต่อสัญญา{tab !== 'resale' && warn('resale') && <span className="cnt-b red">!</span>}</Link>
      </div>

      {profile.verify_status === 'approved' && !(profile.line_user_id && profile.line_friend) && (
        <LineConnect linked={!!profile.line_user_id} friend={!!profile.line_friend} after="/seller" compact />
      )}
      {profile.verify_status !== 'approved' && (
        <div className="alert">
          {profile.verify_status === 'pending' ? <><b>รอทีมงานตรวจสอบตัวตน</b> · ผ่านแล้วจึงลงประกาศได้</>
            : profile.verify_status === 'rejected' ? <><b>ไม่ผ่านการตรวจสอบตัวตน</b> · {profile.verify_reason} · <Link href={`/verify?kind=${tab === 'resale' ? 'resale' : 'rent'}`}>ส่งใหม่</Link></>
            : <><b>ยังไม่ได้ยืนยันตัวตน</b> · ต้องยืนยัน 1 ครั้งก่อนลงประกาศ · <Link href={`/verify?kind=${tab === 'resale' ? 'resale' : 'rent'}`}>ยืนยันตัวตน</Link></>}
        </div>
      )}

      {adminHidden.length > 0 && (
        <div className="alert red"><b>{adminHidden.length} ประกาศถูกแอดมินซ่อน</b> · ดูเหตุผลที่ประกาศด้านล่าง · แก้ไขแล้ว <Link href="/support">แจ้งแอดมินให้ตรวจอีกครั้ง</Link></div>
      )}
      <div className="stats">
        <div><b>{posts.reduce((n, p) => n + p.rooms.length, 0)}</b><span>{tab === 'resale' ? 'สัญญาในประกาศ' : 'ห้องในประกาศ'}</span></div>
        <div><b>{reqs.length}</b><span>การจอง</span></div>
        <div><b>{paid.length}</b><span>ติดจอง (ชำระค่าจองแล้ว)</span></div>
      </div>
      <div className="box"><h2>ลงประกาศฟรี ไม่มีค่าบริการ</h2>
        <p style={{ margin: 0 }}>ผู้จองชำระค่าจอง {pct(s.booking_rate)}% ของ{tab === 'resale' ? 'มูลค่าสัญญา' : 'ค่าห้องต่อเดือน'}ให้เว็บ แล้วห้องขึ้น &quot;ติดจอง&quot; ทันที ผู้จองเห็นเบอร์และ LINE ของคุณเพื่อติดต่อ และคุณเห็นของผู้จองเช่นกัน (แจ้งทาง LINE ด้วยถ้าเชื่อมไว้)</p>
        <p className="note">ติดจองครบ {s.reserve_hold_h} ชม. โดยผู้จองไม่ขอคืนเงิน ระบบเปลี่ยนห้องเป็น &quot;เต็ม&quot; ให้เอง · เปลี่ยนสถานะห้องเองได้ทุกเมื่อ (ว่าง / ติดจอง / เต็ม) · ผู้จองได้รับแจ้งว่ายอดค่าจองใช้ลด{tab === 'resale' ? 'ค่าสัญญา' : 'ค่าห้อง'}ได้ ดูรหัสการจองตอนรับเงิน · ห้องเต็มขณะมีผู้จอง ระบบให้คุณแจ้งลูกค้าแล้วคืนค่าจองให้ลูกค้าเต็มจำนวน</p>
      </div>

      <div className="box"><h2>{tab === 'resale' ? 'ประกาศขายต่อ' : 'ประกาศหอพัก'} ({posts.length})</h2>
        {posts.length === 0 && <p className="note">ยังไม่มีประกาศ{profile.verify_status === 'approved' && <> · <Link href={`/post/new?kind=${tab === 'resale' ? 'resale' : 'rent'}`}>ลงประกาศแรก</Link></>}</p>}
        {posts.map((p) => (
          <div className="ord" key={p.id} style={{ display: 'block' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div><Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> · {p.rooms.length} ห้อง · {p.admin_hidden ? <span className="pill red">ถูกแอดมินซ่อน · {p.admin_reason}</span> : p.status === 'hidden' ? <span className="pill red">ปิดอยู่ (ไม่แสดงบนเว็บ)</span> : <span className="pill ok">แสดงอยู่</span>}
</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Link className="btn sec" href={`/post/${p.id}/edit`}>แก้ไข</Link>
                <RpcButton fn="close_post" args={{ p_post_id: p.id }} label={p.kind === 'resale' ? 'มีคนรับช่วงแล้ว' : 'ปิดประกาศ'} confirm="ปิดประกาศนี้? การจองที่ยังไม่ชำระจะหมดอายุ" />
              </div>
            </div>
            <table className="rooms-t" style={{ marginTop: 8 }}><tbody>
              {p.rooms.map((r) => (
                <tr key={r.id}><td>ห้อง {r.room_no}</td><td>{r.is_air ? 'แอร์' : 'พัดลม'} ชั้น {r.floor}</td><td>{baht(roomPrice(p, r))} บ.</td>
                  <td>{openBy.has(r.id) ? <span className="note">จองโดยคุณ{openBy.get(r.id)!.nickname}</span> : lockedSet.has(r.id) ? <span className="pill lockp">มีคนกำลังชำระค่าจอง</span> : null}</td>
                  <td><RoomStatusControl roomId={r.id} roomNo={r.room_no} status={r.status} holdH={s.reserve_hold_h}
                    booking={openBy.has(r.id) ? { id: openBy.get(r.id)!.id, nickname: openBy.get(r.id)!.nickname, fee: openBy.get(r.id)!.student_fee } : null} /></td></tr>
              ))}
            </tbody></table>
          </div>
        ))}
      </div>

      <div className="box"><h2>การจอง</h2>
        <p className="note" style={{ marginTop: -6 }}>ผู้จองชำระค่าจองแล้ว ห้องขึ้นติดจอง ทั้งสองฝ่ายเห็นเบอร์และ LINE ของกัน</p>
        {reqs.length === 0 && <p className="note">ยังไม่มีการจอง</p>}
        {reqs.map((q) => {
          const x = roomOf(q.room_id); if (!x) return null;
          const item = x.p.kind === 'resale' ? 'ค่าสัญญา' : 'ค่าห้อง';
          return (
            <div className="ord" key={q.id} style={{ display: 'block' }}>
              <div><b>คุณ{q.nickname}</b> จองห้อง {x.r.room_no} ({x.p.dorm_name}) · ย้ายเข้า {q.move_month} · งบ {q.budget}<br />
                <span className="note">จองเมื่อ {fmtTime(q.created_at)}</span><br />
                {q.status === 'stpay' && <span className="pill lockp">กำลังชำระค่าจอง · ถึง {fmtTime(q.student_deadline!)}</span>}
                {q.status === 'open' && <span className="pill resv">ติดจอง · ชำระค่าจอง {baht(q.student_fee)} บาทแล้ว</span>}
                {q.status === 'expired' && <span className="pill">{q.discount_code ? 'ยกเลิกแล้ว · คืนเงินผู้จอง' : 'ไม่ได้ชำระค่าจอง'}</span>}
                {q.status === 'wait' && <span className="pill">คำขอแบบเก่า</span>}
                {q.status === 'cancelled' && <span className="pill">ผู้จองยกเลิก · {q.cancel_reason}</span>}
              </div>
              {q.status === 'open' && <>
                <div className="perk" style={{ margin: '8px 0' }}>รหัสการจอง <b>{q.discount_code}</b> · ผู้จองชำระค่าจอง {baht(q.student_fee)} บาทแล้ว ใช้ลด{item}ให้ผู้จองตอนรับเงิน</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <ContactReveal requestId={q.id} />
                  <div><div className="note" style={{ margin: '0 0 4px' }}>สถานะห้อง {x.r.room_no} (ห้องเต็มขณะมีผู้จอง → กด &quot;เต็ม&quot;)</div>
                    <RoomStatusControl roomId={x.r.id} roomNo={x.r.room_no} status={x.r.status} holdH={s.reserve_hold_h}
                      booking={{ id: q.id, nickname: q.nickname, fee: q.student_fee }} /></div>
                </div>
              </>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
