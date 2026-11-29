import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { POST_SELECT, baht, fmtTime, resaleFee, roomPrice, type Post, type RequestRow, type Settings } from '@/lib/db';
import PayBox from '@/components/site/PayBox';
import RpcButton from '@/components/site/RpcButton';
import ContactReveal from '@/components/site/ContactReveal';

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
      <div className="crumb">หน้าแรก › จัดการประกาศ</div>
      {posted && <div className="alert ok">ลงประกาศเรียบร้อย แสดงบนเว็บแล้ว</div>}
      {saved && <div className="alert ok">บันทึกการแก้ไขแล้ว</div>}
      <div className="dtabs">
        <Link href="/seller?tab=owner" className={tab === 'owner' ? 'on' : undefined}>เจ้าของหอพัก{warnOwner && <span className="cnt-b red">!</span>}</Link>
        <Link href="/seller?tab=resale" className={tab === 'resale' ? 'on' : undefined}>ปล่อยต่อสัญญา</Link>
      </div>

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
        <h1>{profile.verified_name ?? 'ประกาศหอพักของฉัน'}</h1>
        {hidden.length > 0 && (
          <div className="alert red"><b>ประกาศทั้งหมด {hidden.length} โพสต์ถูกปิดชั่วคราว</b> เพราะไม่ได้ชำระ {s.seller_fee} บาทภายใน {s.owner_window_h} ชม. หลังมีผู้สนใจ
            · ยืนยันว่าห้องยังว่างเพื่อเปิดประกาศทั้งหมดอีกครั้ง และชำระ {s.seller_fee} บาทเพื่อให้ผู้สนใจติดต่อคุณได้ทันที<br />
            <div style={{ marginTop: 8 }}><RpcButton fn="confirm_posts" args={{ p_post_id: hidden[0].id }} label="ยืนยันประกาศทั้งหมด (ห้องยังว่าง)" className="btn" /></div>
          </div>
        )}
        <div className="stats">
          <div><b>{posts.reduce((n, p) => n + p.rooms.length, 0)}</b><span>ห้องในประกาศ</span></div>
          <div><b>{reqs.length}</b><span>คำขอติดต่อ</span></div>
          <div><b>{waiting.length}</b><span>คำขอรอคุณชำระ</span></div>
        </div>
        <div className="box"><h2>บิลรอบ {s.bill_days} วัน</h2>
          {billOn ? <div className="alert ok">รอบใช้งานอยู่ถึง <b>{fmtTime(profile.bill_until!)}</b> · ครอบคลุมทุกห้อง ผู้สนใจชำระแล้วติดต่อคุณได้ทันที</div>
            : billEnded ? <div className="alert red"><b>⚠ ยังไม่ได้ชำระบิลรอบใหม่</b><br />ประกาศยังแสดงตามปกติ แต่คุณจะติดต่อผู้สนใจไม่ได้จนกว่าจะชำระ {s.seller_fee} บาท</div>
            : <div className="alert">ยังไม่มีรอบ · ลงประกาศฟรี จ่าย {s.seller_fee} บาทเมื่อมีคนขอติดต่อ หรือจ่ายล่วงหน้าเพื่อให้ผู้สนใจไม่ต้องรอคุณยืนยัน</div>}
          {!billOn && hasRent && <PayBox kind="owner_cycle" target={null} uid={user.id} amount={s.seller_fee} label={`ชำระ ${s.bill_days} วัน`} pending={pendingCycle} />}
        </div>
      </>}
      {tab === 'resale' && <>
        <h1>ประกาศขายต่อสัญญา</h1>
        <div className="box"><h2>ค่าบริการ {s.resale_rate * 100}% ของเงินประกัน</h2>
          <p style={{ margin: 0 }}>ลงประกาศฟรี ชำระครั้งเดียวต่อประกาศ เมื่อมีผู้สนใจขอติดต่อ ภายใน {s.pay_window_h} ชม. · เช่น เงินประกัน 3,000 บาท → {baht(Math.round(3000 * s.resale_rate))} บาท</p>
        </div>
      </>}

      <div className="box"><h2>ประกาศของฉัน</h2>
        {posts.length === 0 && <p className="note">ยังไม่มีประกาศ</p>}
        {posts.map((p) => (
          <div className="ord" key={p.id} style={{ display: 'block' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div><Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> · {p.rooms.length} ห้อง · {p.admin_hidden ? <span className="pill red">ถูกแอดมินซ่อน · {p.admin_reason}</span> : p.status === 'hidden' ? <span className="pill red">ปิดชั่วคราว</span> : <span className="pill ok">แสดงอยู่</span>}
                {p.kind === 'resale' && <span className="note"> · ค่าบริการ {baht(resaleFee(s, p.rooms[0]))} บาท · {p.resale_paid ? 'ชำระแล้ว' : 'ยังไม่ชำระ'}</span>}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Link className="btn sec" href={`/post/${p.id}/edit`}>แก้ไข</Link>
                {p.kind === 'resale' && p.status === 'hidden' && <RpcButton fn="confirm_posts" args={{ p_post_id: p.id }} label="ยืนยันประกาศ (สัญญายังว่าง)" className="btn" />}
                <RpcButton fn="close_post" args={{ p_post_id: p.id }} label={p.kind === 'resale' ? 'มีคนรับช่วงแล้ว ปิดประกาศ' : 'ปิดโพสต์นี้'} confirm="ปิดประกาศนี้? คำขอที่ค้างอยู่จะหมดอายุ" />
              </div>
            </div>
            <table className="rooms-t" style={{ marginTop: 8 }}><tbody>
              {p.rooms.map((r) => (
                <tr key={r.id}><td>ห้อง {r.room_no}</td><td>{r.is_air ? 'แอร์' : 'พัดลม'} ชั้น {r.floor}</td><td>{baht(roomPrice(p, r))} บ.</td>
                  <td>{r.status === 'rented' ? <span className="pill">เช่าแล้ว</span> : openRooms.has(r.id) ? <span className="pill ok">มีผู้ติดต่อสำเร็จ</span> : lockedSet.has(r.id) ? <span className="pill lockp">ล็อกไว้ให้ผู้สนใจ</span> : <span className="pill ok">ว่าง</span>}</td>
                  <td>{p.kind === 'rent' && r.status === 'available' && (openRooms.has(r.id)
                    ? <RpcButton fn="reopen_room" args={{ p_room_id: r.id }} label="ผู้เช่าไม่มา ปล่อยห้องคืน" confirm={`ปล่อยห้อง ${r.room_no} ให้คนอื่นขอได้อีก? ใช้เมื่อผู้ที่ติดต่อไว้ไม่เข้าพัก`} />
                    : <RpcButton fn="mark_room_rented" args={{ p_room_id: r.id }} label="ปล่อยเช่าแล้ว" confirm={`ห้อง ${r.room_no} ปล่อยเช่าแล้ว?`} />)}</td></tr>
              ))}
            </tbody></table>
          </div>
        ))}
        {profile.verify_status === 'approved' && <Link className="btn sec" href={`/post/new?kind=${tab === 'resale' ? 'resale' : 'rent'}`} style={{ marginTop: 10, display: 'inline-flex' }}>+ ลงประกาศเพิ่ม</Link>}
      </div>

      <div className="box"><h2>คำขอติดต่อ</h2>
        <p className="note" style={{ marginTop: -6 }}>คุณชำระ + แนบสลิป → ระบบแจ้งผู้สนใจให้ชำระ {s.student_rate * 100}% → เห็นเบอร์และ LINE ของกันและกัน</p>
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
                ? <PayBox kind="owner_cycle" target={null} uid={user.id} amount={q.owner_fee ?? s.seller_fee} label="จ่ายยืนยันห้องว่าง" pending={pendingCycle} />
                : <PayBox kind="resale_fee" target={x.p.id} uid={user.id} amount={q.owner_fee ?? resaleFee(s, x.r)} label="จ่ายยืนยันว่ายังว่าง" pending={pendingResale.has(x.p.id)} />)}
              {q.status === 'open' && <ContactReveal requestId={q.id} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
