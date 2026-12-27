import Link from 'next/link';
import { requireMe } from '@/lib/supabase/server';
import { POST_SELECT, baht, must, pct, roomPrice, type Post, type RequestRow, type Settings } from '@/lib/db';
import RpcButton from '@/components/site/RpcButton';
import ContactReveal from '@/components/site/ContactReveal';
import RoomStatusControl from '@/components/site/RoomStatusControl';
import NoContactNotice from '@/components/site/NoContactNotice';
import ConfirmStatusBox from '@/components/site/ConfirmStatusBox';
import { CONFIRM_DAYS_DEFAULT, confirmState } from '@/lib/confirm';
import { claimOpen, holdPassed } from '@/lib/no-contact';
import { getT } from '@/lib/i18n-server';
import { fixed, fmtTimeL } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

/** การจองที่จบแล้ว และประกาศที่ปิดแล้ว แสดงกี่รายการล่าสุด (การจองที่ยังติดจองอยู่แสดงครบทุกรายการ) */
const PAST_MAX = 50;

/** จัดการประกาศ: แท็บเจ้าของหอพัก / ปล่อยต่อสัญญา · การจองของประกาศที่ปิดไปแล้วก็ยังอยู่ในหน้านี้ */
export default async function SellerPage({ searchParams }: { searchParams: Promise<{ tab?: string; posted?: string; saved?: string }> }) {
  const { tab: tabParam, posted, saved } = await searchParams;
  const [{ sb, user, profile }, { lang, t }] = await Promise.all([requireMe('/seller'), getT()]);
  const fmtTime = (x: string) => fmtTimeL(lang, x);
  const ac = (air: boolean) => (air ? t('แอร์', 'Air-con') : t('พัดลม', 'Fan'));
  const khun = (n: string) => t(`คุณ${n}`, n);

  const [postRows, st, { data: locked }] = await Promise.all([
    sb.from('posts').select(POST_SELECT).eq('owner_id', user.id).order('created_at', { ascending: false }),
    sb.from('app_settings').select('*').single(),
    sb.rpc('locked_room_ids'),
  ]);
  const s = must(st) as Settings;
  const every = (must(postRows) ?? []) as unknown as Post[];
  const all = every.filter((p) => p.status !== 'closed');
  const kinds = all.length ? all : every;
  const tab = tabParam === 'resale' || (!tabParam && kinds.length && kinds.every((p) => p.kind === 'resale')) ? 'resale' : 'owner';
  const inTab = (p: Post) => (p.kind === 'resale') === (tab === 'resale');
  const posts = all.filter(inTab);
  // ปิดแล้ว: ไม่รวมประกาศที่บันทึกค้างตอนลง (ยังไม่มีห้องหรือรูป เปิดกลับไม่ได้)
  const closed = every.filter((p) => p.status === 'closed' && inTab(p) && p.rooms.length > 0 && p.post_photos.length > 0);
  const roomMap = new Map(every.flatMap((p) => p.rooms.map((r) => [r.id, { p, r }] as const)));

  // การจอง: ที่ติดจองอยู่ดึงครบทั้งสองแท็บ (แท็บอื่นขึ้นจุดเตือน) · ที่เหลือดึงเฉพาะแท็บนี้ ล่าสุดก่อน
  const bookings = (ids: number[]) => sb.from('requests').select('*', { count: 'exact' }).in('room_id', ids).order('created_at', { ascending: false });
  const [openRes, pastRes] = await Promise.all([
    bookings([...roomMap.keys()]).eq('status', 'open'),
    bookings([...roomMap].filter(([, x]) => inTab(x.p)).map(([id]) => id)).neq('status', 'open').limit(PAST_MAX),
  ]);
  const openAll = (must(openRes) ?? []) as RequestRow[];
  const paid = openAll.filter((r) => inTab(roomMap.get(r.room_id)!.p));
  const past = (must(pastRes) ?? []) as RequestRow[];
  const pastCount = pastRes.count ?? past.length;
  const reqs = [...paid, ...past];
  const lockedSet = new Set<number>((locked as number[] | null) ?? []);
  // ห้องที่ผู้จองชำระค่าจองแล้ว (open) — ห้องติดจอง
  const openBy = new Map(openAll.map((r) => [r.room_id, r]));
  const adminHidden = posts.filter((p) => p.admin_hidden);
  const days = s.status_confirm_days ?? CONFIRM_DAYS_DEFAULT;
  // ทุกประกาศที่เปิดอยู่ (ทั้งสองแท็บ) · ปุ่มแดงยืนยันทั้งหมดในครั้งเดียว
  const live = all.filter((p) => p.status === 'active' && !p.admin_hidden);
  const warn = (k: 'rent' | 'resale') => openAll.some((r) => (roomMap.get(r.room_id)!.p.kind === 'resale') === (k === 'resale'));

  return (
    <div className="wrap form">
      <h1>{t('ประกาศของฉัน', 'My listings')}</h1>
      {profile.verified_name && <p className="note" style={{ margin: '0 0 12px' }}>{profile.verified_name} · <Link href={`/u/${user.id}`}>{t('ดูหน้าโปรไฟล์และรีวิวของฉัน', 'See my profile and reviews')}</Link></p>}
      {posted && <div className="alert ok">{t('ลงประกาศเรียบร้อย แสดงบนเว็บแล้ว', 'Posted! Your listing is live.')}</div>}
      {saved && <div className="alert ok">{t('บันทึกการแก้ไขแล้ว', 'Changes saved')}</div>}
      <div className="dtabs">
        <Link href="/seller?tab=owner" className={tab === 'owner' ? 'on' : undefined}>{t('เจ้าของหอ/บ้านเช่า', 'Dorm/house owner')}{tab !== 'owner' && warn('rent') && <span className="cnt-b red">!</span>}</Link>
        <Link href="/seller?tab=resale" className={tab === 'resale' ? 'on' : undefined}>{t('ปล่อยต่อสัญญา', 'Lease resale')}{tab !== 'resale' && warn('resale') && <span className="cnt-b red">!</span>}</Link>
      </div>

      {profile.verify_status !== 'approved' && (
        <div className="alert">
          {profile.verify_status === 'pending' ? <><b>{t('รอทีมงานตรวจสอบตัวตน', 'Waiting for identity review')}</b> · {t('ผ่านแล้วจึงลงประกาศได้', 'you can post once approved')}</>
            : profile.verify_status === 'rejected' ? <><b>{t('ไม่ผ่านการตรวจสอบตัวตน', 'Identity verification rejected')}</b> · {fixed(lang, profile.verify_reason)} · <Link href={`/verify?kind=${tab === 'resale' ? 'resale' : 'rent'}`}>{t('ส่งใหม่', 'Resubmit')}</Link></>
            : <><b>{t('ยังไม่ได้ยืนยันตัวตน', 'Not verified yet')}</b> · {t('ต้องยืนยัน 1 ครั้งก่อนลงประกาศ', 'verify once before posting')} · <Link href={`/verify?kind=${tab === 'resale' ? 'resale' : 'rent'}`}>{t('ยืนยันตัวตน', 'Verify identity')}</Link></>}
        </div>
      )}

      <ConfirmStatusBox posts={live} days={days} lang={lang} />

      {adminHidden.length > 0 && (
        <div className="alert red"><b>{t(`${adminHidden.length} ประกาศถูกแอดมินซ่อน`, `${adminHidden.length} listing(s) hidden by admin`)}</b> · {t('ดูเหตุผลที่ประกาศด้านล่าง · แก้ไขแล้ว', 'see the reason below · fixed it?')} <Link href="/support">{t('แจ้งแอดมินให้ตรวจอีกครั้ง', 'Ask admin to re-check')}</Link></div>
      )}
      <div className="stats">
        <div><b>{posts.reduce((n, p) => n + p.rooms.length, 0)}</b><span>{tab === 'resale' ? t('สัญญาในประกาศ', 'Leases listed') : t('ห้อง/หลังในประกาศ', 'Rooms/houses listed')}</span></div>
        <div><b>{paid.length + pastCount}</b><span>{t('การจอง', 'Bookings')}</span></div>
        <div><b>{paid.length}</b><span>{t('ติดจอง (ชำระค่าจองแล้ว)', 'Reserved (fee paid)')}</span></div>
      </div>
      <div className="box"><h2>{t('ลงประกาศฟรี ไม่มีค่าบริการ', 'Posting is free, no fees')}</h2>
        <p style={{ margin: 0 }}>{lang === 'en'
          ? `Bookers pay the site a ${pct(s.booking_rate)}% booking fee of the ${tab === 'resale' ? 'lease price' : 'deposit'}, and the room shows "Reserved" right away. The booker sees your phone and LINE, and you see theirs.`
          : `ผู้จองชำระค่าจอง ${pct(s.booking_rate)}% ของ${tab === 'resale' ? 'มูลค่าสัญญา' : 'เงินประกัน'}ให้เว็บ แล้วห้องขึ้น "ติดจอง" ทันที ผู้จองเห็นเบอร์และ LINE ของคุณเพื่อติดต่อ และคุณเห็นของผู้จองเช่นกัน`}</p>
        <p className="note">{lang === 'en'
          ? `After ${s.reserve_hold_h} h reserved with no refund request, the room switches to "Taken" automatically · rooms without a booking can change status any time (Available / Reserved / Taken); booked rooms can change after ${s.reserve_hold_h} h · bookers are told the fee comes off the ${tab === 'resale' ? 'lease price' : 'rent'}; check their booking code when you get paid · if a booked room is not actually available, tell the customer to request a full refund on their bookings page`
          : `ติดจองครบ ${s.reserve_hold_h} ชม. โดยผู้จองไม่ขอคืนเงิน ระบบเปลี่ยนห้องเป็น "เต็ม" ให้เอง · ห้องที่ไม่มีผู้จองเปลี่ยนสถานะเองได้ทุกเมื่อ (ว่าง / ติดจอง / เต็ม) ห้องที่มีผู้จองเปลี่ยนได้หลังครบ ${s.reserve_hold_h} ชม. · ผู้จองได้รับแจ้งว่ายอดค่าจองใช้ลด${tab === 'resale' ? 'ค่าสัญญา' : 'ค่าห้อง'}ได้ ดูรหัสการจองตอนรับเงิน · ถ้าห้องที่มีผู้จองไม่ว่างจริง แจ้งลูกค้าให้กดขอคืนเงินเต็มจำนวนที่หน้าการจองของฉัน`}</p>
      </div>

      <div className="box"><h2>{tab === 'resale' ? t('ประกาศขายต่อ', 'Lease listings') : t('ประกาศหอพัก/บ้านเช่า', 'Dorm & house listings')} ({posts.length})</h2>
        {posts.length === 0 && <p className="note">{t('ยังไม่มีประกาศ', 'No listings yet')}{profile.verify_status === 'approved' && <> · <Link href={`/post/new?kind=${tab === 'resale' ? 'resale' : 'rent'}`}>{t('ลงประกาศแรก', 'Post your first')}</Link></>}</p>}
        {posts.map((p) => (
          <div className="ord" key={p.id} style={{ display: 'block' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div><Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> · {p.rooms.length} {p.kind === 'house' ? t('หลัง', p.rooms.length === 1 ? 'house' : 'houses') : t('ห้อง', 'rooms')} · {p.admin_hidden ? <span className="pill red">{t('ถูกแอดมินซ่อน', 'Hidden by admin')} · {p.admin_reason}</span> : p.status === 'hidden' ? <span className="pill red">{t('ปิดอยู่ (ไม่แสดงบนเว็บ)', 'Closed (not shown)')}</span> : confirmState(p.status_confirmed_at, days).expired ? <a href="#confirm" className="pill red">{t('ปิดเป็นส่วนตัว (ไม่ได้ยืนยันสถานะห้อง) · กดปุ่มแดงด้านบน', 'Private (status not confirmed) · tap the red button above')}</a> : <span className="pill ok">{t('แสดงอยู่', 'Live')}</span>}
</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Link className="btn sec" href={`/post/${p.id}/edit`}>{t('แก้ไข', 'Edit')}</Link>
                <RpcButton fn="close_post" args={{ p_post_id: p.id }} label={p.kind === 'resale' ? t('มีคนรับช่วงแล้ว', 'Lease taken over') : t('ปิดประกาศ', 'Close listing')} confirm={t('ปิดประกาศนี้? การจองที่ยังไม่ชำระจะหมดอายุ', 'Close this listing? Unpaid bookings will expire.')} />
              </div>
            </div>
            <div className="tscroll"><table className="rooms-t" style={{ marginTop: 8 }}><tbody>
              {p.rooms.map((r) => (
                <tr key={r.id}><td>{p.kind === 'house' ? t('หลัง', 'House') : t('ห้อง', 'Room')} {r.room_no}</td><td>{ac(r.is_air)} {p.kind === 'house' ? t(`${r.floor} ชั้น`, `${r.floor} storey${r.floor === 1 ? '' : 's'}`) : <>{t('ชั้น', 'floor')} {r.floor}</>}</td><td>{baht(roomPrice(p, r))} {t('บ.', '฿')}</td>
                  <td>{openBy.has(r.id) ? <span className="note">{t('จองโดย', 'Booked by')} {khun(openBy.get(r.id)!.nickname)}</span> : lockedSet.has(r.id) ? <span className="pill lockp">{t('มีคนกำลังชำระค่าจอง', 'Someone is paying the fee')}</span> : null}</td>
                  <td><RoomStatusControl roomId={r.id} roomNo={r.room_no} status={r.status} holdH={s.reserve_hold_h} house={p.kind === 'house'} reservedAt={r.reserved_at}
                    booking={openBy.has(r.id) ? { id: openBy.get(r.id)!.id, nickname: openBy.get(r.id)!.nickname, fee: openBy.get(r.id)!.student_fee } : null} /></td></tr>
              ))}
            </tbody></table></div>
          </div>
        ))}
      </div>

      {closed.length > 0 && (
        <div className="box" id="closed"><h2>{t('ประกาศที่ปิดแล้ว', 'Closed listings')} ({closed.length})</h2>
          <p className="note" style={{ marginTop: -6 }}>{t('เปิดกลับมาได้ทุกเมื่อ ตรวจราคาและสถานะห้องก่อนกดเปิด', 'You can reopen these any time. Check the price and room status first.')}{closed.length > PAST_MAX && ` · ${t(`แสดง ${PAST_MAX} ประกาศล่าสุด`, `showing the latest ${PAST_MAX}`)}`}</p>
          {closed.slice(0, PAST_MAX).map((p) => (
            <div className="ord" key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div><Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> · {p.rooms.length} {p.kind === 'house' ? t('หลัง', p.rooms.length === 1 ? 'house' : 'houses') : t('ห้อง', p.rooms.length === 1 ? 'room' : 'rooms')}{p.admin_hidden && <> · <span className="pill red">{t('ถูกแอดมินซ่อน', 'Hidden by admin')} · {p.admin_reason}</span></>}<br />
                <span className="note">{t('ลงเมื่อ', 'Posted')} {fmtTime(p.created_at)}</span></div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <Link className="btn sec" href={`/post/${p.id}/edit`}>{t('แก้ไข', 'Edit')}</Link>
                {!p.admin_hidden && <RpcButton fn="reopen_post" args={{ p_post_id: p.id }} label={t('เปิดประกาศอีกครั้ง', 'Reopen listing')} confirm={t('เปิดประกาศนี้ให้ทุกคนเห็นอีกครั้ง?', 'Show this listing to everyone again?')} />}
              </div>
            </div>
          ))}
        </div>
      )}

      <NoContactNotice holdH={s.reserve_hold_h} lang={lang} />

      <div className="box" id="bookings"><h2>{t('การจอง', 'Bookings')}</h2>
        <p className="note" style={{ marginTop: -6 }}>{t('ผู้จองชำระค่าจองแล้ว ห้องขึ้นติดจอง ทั้งสองฝ่ายเห็นเบอร์และ LINE ของกัน', 'Once the booker pays, the room is reserved and you both see each other\'s phone and LINE.')}</p>
        {reqs.length === 0 && <p className="note">{t('ยังไม่มีการจอง', 'No bookings yet')}</p>}
        {reqs.map((q) => {
          const x = roomMap.get(q.room_id)!;
          // ติดจองครบเวลาแล้วแต่ติดต่อลูกค้าไม่ได้ → ขอค่าเสียเวลาได้ทันที ไม่ต้องรอเปิดห้องรอบใหม่
          const held = q.status === 'done' || (q.status === 'open' && holdPassed(x.r.reserved_at, s.reserve_hold_h));
          const item = x.p.kind === 'resale' ? t('ค่าสัญญา', 'lease price') : x.p.kind === 'house' ? t('ค่าเช่า', 'rent') : t('ค่าห้อง', 'rent');
          const hs = x.p.kind === 'house';
          return (
            <div className="ord" key={q.id} style={{ display: 'block' }}>
              <div><b>{khun(q.nickname)}</b> {hs ? t('จองหลัง', 'booked house') : t('จองห้อง', 'booked room')} {x.r.room_no} ({x.p.dorm_name}{x.p.status === 'closed' && t(' · ปิดประกาศแล้ว', ' · listing closed')}){q.move_month && <> · {t('ย้ายเข้า', 'move-in')} {q.move_month}</>}{q.budget && <> · {t('งบ', 'budget')} {q.budget}</>}<br />
                <span className="note">{t('จองเมื่อ', 'Booked')} {fmtTime(q.created_at)}</span><br />
                {q.status === 'stpay' && <span className="pill lockp">{t('กำลังชำระค่าจอง · ถึง', 'Paying booking fee · until')} {fmtTime(q.student_deadline!)}</span>}
                {q.status === 'open' && <span className="pill resv">{t(`ติดจอง · ชำระค่าจอง ${baht(q.student_fee)} บาทแล้ว`, `Reserved · ฿${baht(q.student_fee)} fee paid`)}</span>}
                {q.status === 'expired' && <span className="pill">{q.discount_code ? t('ยกเลิกแล้ว · คืนเงินผู้จอง', 'Cancelled · booker refunded')
                  : q.expire_reason === 'closed' ? t('สิ้นสุดแล้ว · ปิดห้องหรือปิดประกาศก่อนชำระ', 'Ended · room or listing closed before payment') : t('ไม่ได้ชำระค่าจอง', 'Fee not paid')}</span>}
                {q.status === 'wait' && <span className="pill">{t('คำขอแบบเก่า', 'Old-style request')}</span>}
                {q.status === 'done' && <span className="pill ok">{t('การจองสำเร็จ · ผู้จองได้ห้องแล้ว', 'Completed · booker got the room')}</span>}
                {q.status === 'cancelled' && <span className="pill">{t('ผู้จองยกเลิก', 'Cancelled by booker')} · {fixed(lang, q.cancel_reason)}</span>}
              </div>
              {held && q.discount_code && claimOpen(q.created_at, s.reserve_hold_h) && (
                <Link className="btn sec" style={{ marginTop: 8 }} href={`/support?nocontact=${encodeURIComponent(q.discount_code)}#msg`}>{t('ติดต่อลูกค้าไม่ได้ · ขอค่าเสียเวลา', "Couldn't reach the booker · claim compensation")}</Link>
              )}
              {q.status === 'open' && <>
                <div className="perk" style={{ margin: '8px 0' }}>{t('รหัสการจอง', 'Booking code')} <b>{q.discount_code}</b> · {t(`ผู้จองชำระค่าจอง ${baht(q.student_fee)} บาทแล้ว ใช้ลด${item}ให้ผู้จองตอนรับเงิน`, `the booker paid a ฿${baht(q.student_fee)} fee; deduct it from the ${item} when you get paid`)}</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <ContactReveal requestId={q.id} who="booker" />
                  <div><div className="note" style={{ margin: '0 0 4px' }}>{hs ? t(`สถานะหลัง ${x.r.room_no} (บ้านมีผู้เช่าขณะมีผู้จอง → กด "เต็ม")`, `House ${x.r.room_no} status (taken while booked → tap "Taken")`) : t(`สถานะห้อง ${x.r.room_no} (ห้องเต็มขณะมีผู้จอง → กด "เต็ม")`, `Room ${x.r.room_no} status (filled while booked → tap "Taken")`)}</div>
                    <RoomStatusControl roomId={x.r.id} roomNo={x.r.room_no} status={x.r.status} holdH={s.reserve_hold_h} house={hs} reservedAt={x.r.reserved_at}
                      booking={{ id: q.id, nickname: q.nickname, fee: q.student_fee }} /></div>
                </div>
              </>}
            </div>
          );
        })}
        {pastCount > past.length && <p className="note">{t(`แสดงการจองที่จบแล้ว ${past.length} รายการล่าสุด จากทั้งหมด ${pastCount}`, `Showing the latest ${past.length} of ${pastCount} past bookings`)}</p>}
      </div>
    </div>
  );
}
