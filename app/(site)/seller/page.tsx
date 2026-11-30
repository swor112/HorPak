import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { POST_SELECT, baht, fmtTime, resaleFee, roomPrice, type Post, type RequestRow, type Settings } from '@/lib/db';
import PayBox from '@/components/site/PayBox';
import RpcButton from '@/components/site/RpcButton';
import ContactReveal from '@/components/site/ContactReveal';
import LineConnect from '@/components/site/LineConnect';

export const dynamic = 'force-dynamic';

/** จัดการประกาศ: แท็บเจ้าของหอพัก / ปล่อยต่อสัญญา */
export default async function SellerPage({ searchParams }: { searchParams: Promise<{ tab?: string; posted?: string; saved?: string }> }) {
  const { tab: tabParam, posted, saved } = await searchParams;
  const { sb, user, profile } = await getMe();
  if (!user || !profile) redirect('/login?next=/seller');

  const [{ data: postData }, { data: st }, { data: locked }, { data: pays }] = await Promise.all([
    sb.from('posts').select(POST_SELECT).eq('owner_id', user.id).neq('status', 'closed').order('created_at', { ascending: false }),
    sb.from('app_settings').select('*').single(),
    sb.rpc('locked_room_ids'),
    sb.from('payments').select('kind,post_id').eq('payer_id', user.id).eq('status', 'pending'),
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
  // ห้องที่มีดีลจ่ายครบแล้ว (open) — เจ้าของปล่อยคืนได้ถ้าผู้เช่าไม่มา
  const openRooms = new Set(reqs.filter((r) => r.status === 'open').map((r) => r.room_id));
  const roomOf = (id: number) => { for (const p of posts) { const r = p.rooms.find((x) => x.id === id); if (r) return { p, r }; } return null; };
  const pendingCycle = (pays ?? []).some((x) => x.kind === 'owner_cycle');
  const pendingResale = new Set((pays ?? []).filter((x) => x.kind === 'resale_fee').map((x) => x.post_id));

  const billOn = profile.bill_until && new Date(profile.bill_until) > new Date();
  const billEnded = profile.bill_until && !billOn;
  const hidden = posts.filter((p) => p.status === 'hidden' && !p.admin_hidden);
  const adminHidden = posts.filter((p) => p.admin_hidden);
  const waiting = reqs.filter((r) => r.status === 'wait');
  const hasRent = all.some((p) => p.kind === 'rent');
  const warnOwner = all.some((p) => p.kind === 'rent' && p.status === 'hidden') || (billEnded && hasRent);

  return (
    <div className="wrap form">
      <h1>ประกาศของฉัน</h1>
      {profile.verified_name && <p className="note" style={{ margin: '0 0 12px' }}>{profile.verified_name}</p>}
      {posted && <div className="alert ok">ลงประกาศเรียบร้อย แสดงบนเว็บแล้ว</div>}
      {saved && <div className="alert ok">บันทึกการแก้ไขแล้ว</div>}
      <div className="dtabs">
        <Link href="/seller?tab=owner" className={tab === 'owner' ? 'on' : undefined}>เจ้าของหอพัก{warnOwner && <span className="cnt-b red">!</span>}</Link>
        <Link href="/seller?tab=resale" className={tab === 'resale' ? 'on' : undefined}>ปล่อยต่อสัญญา</Link>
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
      {tab === 'owner' && <>
        {hidden.length > 0 && (
          <div className="alert red"><b>ประกาศ {hidden.length} รายการถูกปิดชั่วคราว</b><br />
            มีคนขอติดต่อแต่ไม่ได้ชำระ {s.seller_fee} บาทภายใน {s.owner_window_h} ชม. ถ้าห้องยังว่างอยู่ กดเปิดประกาศกลับมาได้เลย
            <div style={{ marginTop: 8 }}><RpcButton fn="confirm_posts" args={{ p_post_id: hidden[0].id }} label="ห้องยังว่าง เปิดประกาศอีกครั้ง" className="btn" /></div>
          </div>
        )}
        <div className="stats">
          <div><b>{posts.reduce((n, p) => n + p.rooms.length, 0)}</b><span>ห้องในประกาศ</span></div>
          <div><b>{reqs.length}</b><span>คำขอติดต่อ</span></div>
          <div><b>{waiting.length}</b><span>รอคุณชำระ</span></div>
        </div>
        <div className="box" id="bill"><h2>ค่าบริการรอบ {s.bill_days} วัน</h2>
          {billOn ? <div className="alert ok">ชำระแล้ว ใช้ได้ถึง <b>{fmtTime(profile.bill_until!)}</b> ครอบคลุมทุกห้อง มีคนขอติดต่อเมื่อไหร่ไปต่อได้ทันที</div>
            : billEnded ? <div className="alert red"><b>รอบเก่าหมดแล้ว</b><br />ประกาศยังขึ้นเว็บตามปกติ แต่ต้องชำระ {s.seller_fee} บาทก่อน ถึงจะได้ข้อมูลติดต่อของคนที่สนใจ</div>
            : <p className="note" style={{ marginTop: 0 }}>ลงประกาศฟรี มีคนขอติดต่อเมื่อไหร่ค่อยชำระ {s.seller_fee} บาท หรือจะชำระไว้ก่อนเลยก็ได้ คนที่ขอจะได้ไม่ต้องรอ</p>}
          {!billOn && hasRent && <PayBox kind="owner_cycle" target={null} uid={user.id} amount={s.seller_fee} label={waiting.length ? `ชำระเพื่อตอบรับ ${waiting.length} คำขอ` : `ชำระรอบ ${s.bill_days} วัน`} pending={pendingCycle} />}
        </div>
      </>}
      {tab === 'resale' && <>
        <h1>ประกาศขายต่อสัญญา</h1>
        <div className="box"><h2>ค่าบริการ {s.resale_rate * 100}% ของเงินประกัน</h2>
          <p style={{ margin: 0 }}>ลงฟรี ชำระครั้งเดียวต่อประกาศตอนมีคนขอติดต่อ (ภายใน {s.pay_window_h} ชม.) เช่น เงินประกัน 3,000 บาท ค่าบริการ {baht(Math.round(3000 * s.resale_rate))} บาท</p>
        </div>
      </>}

      <div className="box"><h2>{tab === 'resale' ? 'ประกาศขายต่อ' : 'ประกาศหอพัก'} ({posts.length})</h2>
        {posts.length === 0 && <p className="note">ยังไม่มีประกาศ{profile.verify_status === 'approved' && <> · <Link href={`/post/new?kind=${tab === 'resale' ? 'resale' : 'rent'}`}>ลงประกาศแรก</Link></>}</p>}
        {posts.map((p) => (
          <div className="ord" key={p.id} style={{ display: 'block' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div><Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> · {p.rooms.length} ห้อง · {p.admin_hidden ? <span className="pill red">ถูกแอดมินซ่อน · {p.admin_reason}</span> : p.status === 'hidden' ? <span className="pill red">ปิดชั่วคราว</span> : <span className="pill ok">แสดงอยู่</span>}
                {p.kind === 'resale' && <span className="note"> · ค่าบริการ {baht(resaleFee(s, p.rooms[0]))} บาท · {p.resale_paid ? 'ชำระแล้ว' : 'ยังไม่ชำระ'}</span>}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Link className="btn sec" href={`/post/${p.id}/edit`}>แก้ไข</Link>
                {p.kind === 'resale' && p.status === 'hidden' && <RpcButton fn="confirm_posts" args={{ p_post_id: p.id }} label="ยังว่าง เปิดประกาศอีกครั้ง" className="btn" />}
                <RpcButton fn="close_post" args={{ p_post_id: p.id }} label={p.kind === 'resale' ? 'มีคนรับช่วงแล้ว' : 'ปิดประกาศ'} confirm="ปิดประกาศนี้? คำขอที่ค้างอยู่จะหมดอายุ" />
              </div>
            </div>
            <table className="rooms-t" style={{ marginTop: 8 }}><tbody>
              {p.rooms.map((r) => (
                <tr key={r.id}><td>ห้อง {r.room_no}</td><td>{r.is_air ? 'แอร์' : 'พัดลม'} ชั้น {r.floor}</td><td>{baht(roomPrice(p, r))} บ.</td>
                  <td>{r.status === 'rented' ? <span className="pill">เช่าแล้ว</span> : openRooms.has(r.id) ? <span className="pill ok">มีผู้ติดต่อสำเร็จ</span> : lockedSet.has(r.id) ? <span className="pill lockp">ล็อกไว้ให้ผู้สนใจ</span> : <span className="pill ok">ว่าง</span>}</td>
                  <td>{p.kind === 'rent' && r.status === 'available' && (openRooms.has(r.id)
                    ? <RpcButton fn="reopen_room" args={{ p_room_id: r.id }} label="คนนี้ไม่มา เปิดห้องให้คนอื่น" confirm={`ปล่อยห้อง ${r.room_no} ให้คนอื่นขอได้อีก? ใช้เมื่อผู้ที่ติดต่อไว้ไม่เข้าพัก`} />
                    : <RpcButton fn="mark_room_rented" args={{ p_room_id: r.id }} label="ให้เช่าแล้ว" confirm={`ห้อง ${r.room_no} มีคนเช่าแล้ว?`} />)}</td></tr>
              ))}
            </tbody></table>
          </div>
        ))}
      </div>

      <div className="box"><h2>คำขอติดต่อ</h2>
        <p className="note" style={{ marginTop: -6 }}>คุณชำระก่อน แล้วผู้สนใจชำระ {s.student_rate * 100}% จากนั้นทั้งสองฝ่ายจะเห็นเบอร์และ LINE ของกัน</p>
        {reqs.length === 0 && <p className="note">ยังไม่มีคำขอ</p>}
        {reqs.map((q) => {
          const x = roomOf(q.room_id); if (!x) return null;
          return (
            <div className="ord" key={q.id} style={{ display: 'block' }}>
              <div><b>คุณ{q.nickname}</b> สนใจห้อง {x.r.room_no} ({x.p.dorm_name}) · ย้ายเข้า {q.move_month} · งบ {q.budget}<br />
                <span className="note">ขอเมื่อ {fmtTime(q.created_at)}</span><br />
                {q.status === 'wait' && <span className="pill lockp">รอคุณชำระ · ถึง {fmtTime(q.owner_deadline!)}</span>}
                {q.status === 'stpay' && <span className="pill ok">คุณชำระแล้ว · รอผู้สนใจชำระ</span>}
                {q.status === 'open' && <span className="pill ok">ติดต่อกันได้แล้ว</span>}
                {q.status === 'expired' && <span className="pill">หมดเวลา</span>}
                {q.status === 'cancelled' && <span className="pill">ผู้สนใจยกเลิก · {q.cancel_reason}</span>}
              </div>
              {q.status === 'wait' && (x.p.kind === 'rent'
                ? <p className="note">{pendingCycle ? 'ส่งสลิปแล้ว รอทีมงานตรวจ' : <>ชำระค่าบริการรอบ {s.bill_days} วัน <a href="#bill">ด้านบน</a> ครั้งเดียว ทุกคำขอที่รออยู่จะไปต่อพร้อมกัน</>}</p>
                : <PayBox kind="resale_fee" target={x.p.id} uid={user.id} amount={q.owner_fee ?? resaleFee(s, x.r)} label="ยังว่าง ชำระค่าบริการ" pending={pendingResale.has(x.p.id)} />)}
              {q.status === 'open' && <ContactReveal requestId={q.id} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
