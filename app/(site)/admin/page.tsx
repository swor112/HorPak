import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { baht, errText, fmtTime, isUuid, must, rowId, type BlockedTerm, type Settings } from '@/lib/db';
import { ADMIN_ACTIONS } from '@/lib/admin-log';
import { CONFIRM_DAYS_DEFAULT, confirmState } from '@/lib/confirm';
import { supportThread } from '@/lib/support';
import { getT } from '@/lib/i18n-server';
import { REVIEW_REPORT_EN, fmtDateL } from '@/lib/i18n';
import { KINDS } from '@/lib/config';
import { PaymentReview, VerifyReview } from './Review';
import { PostModeration, ReviewToggle, SettingsForm, SupportReply, UserActions } from './AdminActions';
import MfaGate from './MfaGate';
import AutoRefresh from './AutoRefresh';
import SecureFile from './SecureFile';
import SlipOkStatus from './SlipOkStatus';
import { NotifyDelete, NotifySend } from './NotifyAdmin';
import AmenityAdmin from './AmenityAdmin';
import ServiceAdmin, { type IdProof, type PartnerAccount } from './ServiceAdmin';
import { DEFAULT_CATEGORIES, catName, catOf, ownerOk, type ServiceCategory } from '@/lib/services';
import { bookingCodeTerm } from '@/lib/bookings';
import { getServiceCategoriesSafe } from '@/lib/public-cache';
import { AdminProfileEdit, DeleteVerifyFile, DisputeActions, PdpaUserTools, ReportResolve, ReviewReportResolve } from './Cases';
import BlockedTerms from './BlockedTerms';
import { DISPUTE_KINDS, DISPUTE_STATUS, PAY_KIND, REFUND_REASONS, REPORT_REASONS, RETENTION, REVIEW_REPORT_REASONS, ROOM_ACTOR, hoursAfter, isRefundReason, roomLogReason, type RoomLog } from '@/lib/moderation';
import ThemeForm from './ThemeForm';
import Icon, { type IconName } from '@/components/site/Icon';
import PolicyForm from './PolicyForm';
import { PRIVACY_DEFAULT } from '@/lib/privacy-default';
import PartnerPhotos from '@/components/site/PartnerPhotos';
import { TERMS_DEFAULT } from '@/lib/terms-default';
import Overview, { PERIODS, type Active, type Dash } from './Overview';
import { DEFAULT_THEME, type SiteTheme } from '@/lib/theme';

export const dynamic = 'force-dynamic';

/** rpc admin_dashboard ตอบ null หรือขาดบางส่วน (เช่นยังไม่ apply migration) → เติม 0 ให้ครบ หน้า Overview ไม่พัง */
const ZERO_DASH: Dash = {
  days: 0,
  revenue: { period: 0, prev: 0, all_time: 0, booking_fee: 0, legacy: 0, auto: 0, count: 0 },
  payments: { pending: 0, pending_amount: 0, rejected: 0 },
  refunds: { period: 0, count: 0 },
  reports_open: 0,
  disputes_open: 0,
  users: { total: 0, new: 0, new_prev: 0, verified: 0, banned: 0, admins: 0 },
  verifications: { pending: 0, approved: 0, rejected: 0 },
  posts: { active: 0, active_rent: 0, active_house: 0, active_resale: 0, system_hidden: 0, admin_hidden: 0, new: 0, closed: 0 },
  rooms: { listed: 0, available: 0, rented: 0, locked: 0, avg_rent: null },
  requests: { new: 0, new_prev: 0, stpay: 0, paid: 0, open: 0, expired_student: 0, expired_closed: 0, cancelled: 0 },
  support: { unread_users: 0, messages: 0 },
  reviews: { count: 0, avg: null, hidden: 0 },
  top_zones: [],
  daily: [],
};
/** admin_active_users ยังไม่มี (ยังไม่ apply migration) หรือตอบผิดรูป → ไม่แสดงช่องนี้ */
const activeOrNull = (raw: unknown): Active | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const n = (k: string) => Number(r[k]) || 0;
  return { now: n('now'), day: n('day'), week: n('week'), month: n('month') };
};
const dashOrZero = (raw: unknown, days: number): Dash => {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<Dash>;
  const obj = <K extends keyof Dash>(k: K) => ({ ...(ZERO_DASH[k] as object), ...(d[k] && typeof d[k] === 'object' ? (d[k] as object) : {}) }) as Dash[K];
  return {
    ...ZERO_DASH, ...d,
    days: typeof d.days === 'number' ? d.days : days,
    revenue: obj('revenue'), payments: obj('payments'), refunds: obj('refunds'), users: obj('users'), verifications: obj('verifications'),
    posts: obj('posts'), rooms: obj('rooms'), requests: obj('requests'), support: obj('support'), reviews: obj('reviews'),
    reports_open: Number(d.reports_open) || 0, disputes_open: Number(d.disputes_open) || 0,
    top_zones: Array.isArray(d.top_zones) ? d.top_zones : [], daily: Array.isArray(d.daily) ? d.daily : [],
  };
};

const KIND_TH: Record<string, string> = PAY_KIND;
/** เมนูแอดมินแบ่งเป็นหมวด: งานที่ต้องจัดการขึ้นก่อน แล้วค่อยข้อมูล การสื่อสาร และการตั้งค่า */
const GROUPS: { name: string; tabs: [string, string, IconName][] }[] = [
  { name: '', tabs: [['overview', 'ภาพรวม', 'home']] },
  { name: 'งานที่ต้องตรวจ', tabs: [['verify', 'ตรวจตัวตน', 'shield'], ['pay', 'ตรวจสลิป', 'bolt'], ['bookings', 'การจอง', 'calendar'], ['reports', 'รายงานประกาศ', 'megaphone'], ['disputes', 'ข้อพิพาท', 'swap'], ['support', 'ข้อความช่วยเหลือ', 'chat']] },
  { name: 'ข้อมูลบนเว็บ', tabs: [['posts', 'ประกาศ', 'building'], ['users', 'ผู้ใช้', 'user'], ['reviews', 'รีวิว', 'sparkles'], ['roomlog', 'ประวัติสถานะห้อง', 'calendar']] },
  { name: 'ส่งข่าวถึงผู้ใช้', tabs: [['notify', 'ส่งแจ้งเตือน', 'bell']] },
  { name: 'ตั้งค่าเว็บ', tabs: [['settings', 'ตั้งค่าระบบ', 'filter'], ['theme', 'หน้าตาเว็บ', 'sun'], ['amenities', 'สิ่งอำนวยความสะดวก', 'list'], ['services', 'บริการเสริม', 'truck'], ['terms', 'คำต้องห้าม', 'shield'], ['policy', 'นโยบายและเงื่อนไข', 'news']] },
  { name: 'ความเป็นส่วนตัวและประวัติ', tabs: [['pdpa', 'ข้อมูลส่วนบุคคล', 'userplus'], ['log', 'ประวัติแอดมิน', 'refresh']] },
];
const TABS = GROUPS.flatMap((g) => g.tabs);

type SP = { tab?: string; q?: string; u?: string; f?: string; days?: string; post?: string };

/**
 * หน้าแอดมิน: ใช้ได้เฉพาะ role = admin และต้องยืนยัน 2 ชั้นแล้ว (ฐานข้อมูลบังคับซ้ำทุกคำสั่ง)
 * รายการหลักของแต่ละแท็บอ่านด้วย must(): อ่านไม่สำเร็จขึ้นหน้า "โหลดไม่สำเร็จ ลองใหม่" ไม่บอกผิดว่า "ไม่มีรายการ"
 */
export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { sb, user, profile, aal, down } = await getMe();
  if (down || (user && !profile)) throw new Error('admin profile unavailable');
  if (profile?.role !== 'admin' || profile.banned_at) notFound();

  if (aal !== 'aal2') return (
    <div className="wrap form"><div className="crumb">หน้าแรก › แอดมิน</div><h1>หน้าแอดมิน</h1><MfaGate /></div>
  );

  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'overview';
  const userId = isUuid(sp.u) ? sp.u : undefined;

  // ตัวเลขแจ้งเตือนบนแท็บ (อ่านไม่ได้ = ไม่ขึ้นตัวเลข เมนูยังใช้ได้)
  const [{ count: nV }, { count: nP }, threads, { data: openReports }, { count: nD }, { count: nB }, { data: openRvReports }, { lang, t }, partners] = await Promise.all([
    sb.from('verifications').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.rpc('admin_support_threads'),
    sb.from('post_reports').select('post_id').eq('status', 'open'),
    sb.from('disputes').select('id', { count: 'exact', head: true }).in('status', ['open', 'investigating']),
    sb.from('requests').select('id', { count: 'exact', head: true }).eq('status', 'open').gte('updated_at', new Date(Date.now() - 86_400_000).toISOString()),
    sb.from('review_reports').select('review_id').eq('status', 'open'),
    getT(),
    sb.rpc('admin_service_partner_accounts'),
  ]);
  // ใบสมัครที่อนุมัติได้เลย (ยืนยันตัวตนแล้ว) · ที่ยังไม่ยืนยันจะไปนับที่ "ตรวจตัวตน"
  const nS = ((partners.data ?? []) as PartnerAccount[]).filter((p) => p.review_status === 'pending' && ownerOk(p)).length;
  const unread = ((threads.data ?? []) as { unread: number }[]).reduce((a, t) => a + Number(t.unread), 0);
  const badge: Record<string, number> = { verify: nV ?? 0, pay: nP ?? 0, support: unread, reports: new Set((openReports ?? []).map((r) => r.post_id)).size, disputes: nD ?? 0, bookings: nB ?? 0, services: nS,
    reviews: new Set((openRvReports ?? []).map((r) => r.review_id)).size };

  const cur = TABS.find(([k]) => k === tab)!;
  const todo = Object.values(badge).reduce((a, b) => a + b, 0);
  let body: React.ReactNode = null;

  if (tab === 'overview') {
    const days = PERIODS.find((p) => String(p) === sp.days) ?? 30;
    const [{ data, error }, { data: act }] = await Promise.all([sb.rpc('admin_dashboard', { p_days: days }), sb.rpc('admin_active_users')]);
    body = (
      <>
        <div className="periods">
          <span className="note" style={{ margin: 0 }}>ดูย้อนหลัง</span>
          {PERIODS.map((p) => <Link key={p} href={`/admin?tab=overview&days=${p}`} className={p === days ? 'on' : undefined}>{p} วัน</Link>)}
        </div>
        {error ? <div className="alert red">โหลดตัวเลขไม่สำเร็จ: {errText(error)}</div> : <Overview d={dashOrZero(data, days)} active={activeOrNull(act)} />}
        <AutoRefresh ms={60_000} />
      </>
    );
  }

  if (tab === 'bookings') {
    // ค้นหารหัสการจอง: ดูทุกสถานะ ไม่สนใจตัวกรอง · พิมพ์มาแต่ไม่มีตัวอักษรอังกฤษหรือตัวเลขเลย = ไม่พบ
    const code = bookingCodeTerm(sp.q); const searching = !!sp.q?.length;
    const f = searching ? '' : sp.f === 'all' ? 'all' : sp.f === 'stpay' ? 'stpay' : 'open';
    let q = sb.from('requests').select('id,status,nickname,move_month,budget,student_id,student_fee,discount_code,student_deadline,created_at,updated_at,expire_reason,payments(status),rooms(room_no,posts(id,kind,dorm_name,poster_name,owner_id))')
      .order('updated_at', { ascending: false }).limit(100);
    q = searching ? q.ilike('discount_code', `%${code}%`) : f === 'open' ? q.eq('status', 'open') : f === 'stpay' ? q.eq('status', 'stpay') : q.not('discount_code', 'is', null);
    type B = { id: number; status: string; nickname: string; move_month: string | null; budget: string | null; student_id: string; student_fee: number | null;
      discount_code: string | null; student_deadline: string | null; created_at: string; updated_at: string; expire_reason: string | null; payments: { status: string }[];
      rooms: { room_no: string; posts: { id: number; kind: keyof typeof KINDS; dorm_name: string; poster_name: string; owner_id: string } | null } | null };
    const list = (searching && !code ? [] : must(await q) ?? []) as unknown as B[];
    const ids = [...new Set(list.flatMap((b) => [b.student_id, b.rooms?.posts?.owner_id].filter(Boolean) as string[]))];
    const ps = ids.length ? must(await sb.from('profiles').select('id,phone,line_id,nickname').in('id', ids)) : [];
    const who = new Map((ps ?? []).map((x) => [x.id, x]));
    const ENDED: Record<string, string> = { done: 'สำเร็จแล้ว', expired: 'ลูกค้าไม่ได้ห้อง · เรื่องคืนเงินอยู่ที่แท็บข้อพิพาท', cancelled: 'ยกเลิกแล้ว' };
    body = (
      <div className="box adm"><h2>การจอง</h2>
        <p className="note" style={{ marginTop: -6 }}>ผู้จองที่ชำระค่าจองแล้ว (ห้องติดจอง ผู้จองเห็นเบอร์เจ้าของโพสต์แล้ว) · ห้องเต็มขณะมีผู้จอง เจ้าของกด &quot;เต็ม&quot; แล้วระบบเปิดเรื่องคืนเงินในแท็บข้อพิพาทให้</p>
        <form className="adm-act" style={{ marginBottom: 10 }}>
          <input type="hidden" name="tab" value="bookings" />
          <input name="q" defaultValue={sp.q} maxLength={30} autoCapitalize="characters" autoComplete="off" aria-label="ค้นหารหัสการจอง" placeholder="ค้นหารหัสการจอง เช่น HS35A1B2" style={{ maxWidth: 300 }} />
          <button className="btn sec">ค้นหา</button>
          {searching && <Link className="note" href="/admin?tab=bookings">ล้างการค้นหา</Link>}
        </form>
        <div className="periods">
          {([['open', 'ติดจองอยู่'], ['stpay', 'กำลังชำระ'], ['all', 'ชำระแล้วทั้งหมด']] as const).map(([k, n]) =>
            <Link key={k} href={`/admin?tab=bookings&f=${k}`} className={f === k ? 'on' : undefined}>{n}</Link>)}
        </div>
        {list.length === 0 && <p className="note">{searching ? 'ไม่พบรหัสการจองนี้ ลองพิมพ์แค่บางส่วนของรหัส' : 'ไม่มีรายการ'}</p>}
        {list.map((b) => {
          const post = b.rooms?.posts; const st = who.get(b.student_id); const ow = post ? who.get(post.owner_id) : null;
          return (
            <div className="ord" key={b.id} style={{ display: 'block' }}>
              <b>{post ? <Link href={`/p/${post.id}`}>{post.dorm_name}</Link> : '-'} {post?.kind === 'house' ? 'หลัง' : 'ห้อง'} {b.rooms?.room_no}</b>{post?.kind === 'resale' && ' (ขายต่อสัญญา)'}
              {' · '}{b.status === 'open' ? <span className="pill ok">ชำระ {baht(b.student_fee)} บาทแล้ว</span>
                : b.status === 'stpay' && b.payments.some((x) => x.status === 'pending') ? <Link className="pill lockp" href="/admin?tab=pay">ส่งสลิป {baht(b.student_fee)} บาทแล้ว รอผลตรวจ</Link>
                : b.status === 'stpay' ? <span className="pill lockp">รอชำระ {baht(b.student_fee)} บาท ถึง {b.student_deadline && fmtTime(b.student_deadline)}</span>
                : <span className="pill">{ENDED[b.status] ?? b.status}</span>}
              <br /><span className="note">จอง {fmtTime(b.created_at)}{b.discount_code && <> · รหัส {b.discount_code}</>} {b.move_month && <> · ย้ายเข้า {b.move_month}</>}{b.budget && <> · งบ {b.budget}</>}</span>
              <table className="kv" style={{ marginTop: 6 }}><tbody>
                <tr><th>ผู้จอง</th><td>คุณ{b.nickname} · {st?.phone ?? '-'} · LINE {st?.line_id ?? '-'} · <Link href={`/admin?tab=users&u=${b.student_id}`}>ดูบัญชี</Link></td></tr>
                <tr><th>ผู้ลงประกาศ</th><td>{post?.poster_name ?? '-'} · {ow?.phone ?? '-'} · LINE {ow?.line_id ?? '-'}</td></tr>
              </tbody></table>
            </div>
          );
        })}
      </div>
    );
  }

  if (tab === 'policy') {
    // อ่านไม่ได้ต้องไม่แสดงข้อความเริ่มต้นแทน (กดบันทึกแล้วจะทับข้อความที่แอดมินเขียนไว้)
    const pgs = must(await sb.from('site_pages').select('key,body').in('key', ['privacy', 'terms']));
    const pv = pgs?.find((x) => x.key === 'privacy')?.body as string | undefined;
    const tm = pgs?.find((x) => x.key === 'terms')?.body as string | undefined;
    body = (
      <>
        <div className="box"><h2>นโยบายความเป็นส่วนตัว</h2>
          <PolicyForm body={pv ?? PRIVACY_DEFAULT} custom={!!pv} />
        </div>
        <div className="box"><h2>เงื่อนไขการใช้งาน</h2>
          <PolicyForm page="terms" body={tm ?? TERMS_DEFAULT} custom={!!tm} />
        </div>
      </>
    );
  }

  if (tab === 'services') {
    const sv = (must(partners) ?? []) as PartnerAccount[];
    const [stRes, scRes] = await Promise.all([
      sb.from('app_settings').select('partner_signup_open,partner_services_closed,partner_zones_closed').single(),
      sb.from('service_categories').select('key,th,en,sub_th,sub_en,icon,photo_path,price_from,sort,active').order('sort').order('key'),
    ]);
    const st = must(stRes);
    const sc = must(scRes);
    // หลักฐานบัตรของเจ้าของร้าน: ใช้ใบล่าสุด ให้แอดมินดูได้จากหน้านี้เลย
    const owners = [...new Set(sv.map((p) => p.owner_id).filter((x): x is string => !!x))];
    const proofs = owners.length
      ? must(await sb.from('verifications').select('id,user_id,status,full_name,card_path,selfie_path,submitted_at').in('user_id', owners).order('submitted_at'))
      : [];
    const ids = Object.fromEntries((proofs ?? []).map((v) => [v.user_id, v])) as Record<string, IdProof>;
    body = (
      <div className="box"><h2>บริการเสริม</h2>
        <ServiceAdmin ids={ids} me={user?.id ?? ''} items={sv} cats={(sc?.length ? sc : DEFAULT_CATEGORIES) as ServiceCategory[]}
          signup={{ open: !!st?.partner_signup_open, services: (st?.partner_services_closed ?? []) as string[], zones: (st?.partner_zones_closed ?? []) as string[] }} />
      </div>
    );
  }

  if (tab === 'amenities') {
    const am = must(await sb.from('amenities').select('key,label,sort,active').order('sort').order('key'));
    body = (
      <div className="box"><h2>สิ่งอำนวยความสะดวก</h2>
        <AmenityAdmin items={(am ?? []) as { key: string; label: string; sort: number; active: boolean }[]} />
      </div>
    );
  }

  if (tab === 'notify') {
    type NRow = { id: number; kind: string; audience: string; title: string; body: string | null; link: string | null; created_at: string };
    const ns = (must(await sb.rpc('admin_list_notifications', { p_limit: 50 })) ?? []) as NRow[];
    const AUD_TH: Record<string, string> = { all: 'ทุกบัญชี', seeker: 'ผู้หาห้อง', seller: 'บัญชียืนยันตัวตนแล้ว' };
    const KIND_N: Record<string, string> = { news: 'ข่าวสาร', update: 'อัปเดตเว็บ', admin: 'ประกาศจากทีมงาน' };
    body = (
      <>
        <div className="box"><h2>ส่งแจ้งเตือนขึ้นกระดิ่ง</h2>
          <p className="note" style={{ marginTop: -6 }}>ข่าวสาร อัปเดตเว็บ หรือประกาศจากทีมงาน ขึ้นที่กระดิ่งของผู้ใช้ทันที · แจ้งเตือนการจอง ยืนยันตัวตน คืนเงิน ระบบส่งให้เองอัตโนมัติ</p>
          <NotifySend />
        </div>
        <div className="box adm"><h2>ที่ส่งไปแล้ว ({ns.length})</h2>
          {ns.length === 0 && <p className="note">ยังไม่เคยส่ง</p>}
          {ns.map((n) => (
            <div className="adm-row" key={n.id}>
              <div><b>{n.title}</b> <span className="pill">{KIND_N[n.kind] ?? n.kind}</span> <span className="pill lockp">{AUD_TH[n.audience] ?? n.audience}</span><br />
                {n.body && <span className="note">{n.body}<br /></span>}
                <span className="note">{fmtTime(n.created_at)}{n.link && <> · ลิงก์ {n.link}</>}</span></div>
              <NotifyDelete id={n.id} />
            </div>
          ))}
        </div>
      </>
    );
  }

  if (tab === 'verify') {
    const vs = must(await sb.from('verifications').select('*').eq('status', 'pending').order('submitted_at'));
    const shops = (must(partners) ?? []) as PartnerAccount[];
    // ใบสมัครพาร์ทเนอร์ที่ส่งมาก่อนบัตร จะได้รับอนุมัติพร้อมกัน (เงื่อนไขเดียวกับ admin_review_verification)
    const cats = await getServiceCategoriesSafe();
    const verifs = (vs ?? []).map((v) => {
      const mine = shops.filter((p) => p.owner_id === v.user_id && p.review_status === 'pending');
      const apps = v.kind !== 'partner' ? [] : mine.filter((p) => p.consent_at && p.applied_at && Date.parse(p.applied_at) <= Date.parse(v.submitted_at));
      // later = ใบสมัครที่ไม่ได้อนุมัติพร้อมบัตร ต้องไปกดต่อที่แท็บบริการเสริม
      return { v, apps, later: mine.filter((p) => !apps.includes(p)) };
    });
    body = (
      <div className="box adm"><h2>รอตรวจตัวตน ({verifs.length})</h2>
        {verifs.length === 0 && <p className="note">ไม่มีรายการรอตรวจ</p>}
        <p className="note" style={{ marginTop: -6 }}>ทุกครั้งที่กดดูรูปบัตรหรือเอกสาร ระบบจะบันทึกว่าใครเปิดเมื่อไหร่ (ดูได้ในแท็บข้อมูลส่วนบุคคล)</p>
        {verifs.map(({ v, apps, later }) => (
          <div className="ord" key={v.id} style={{ display: 'block' }}>
            <b>{v.full_name}</b> · {v.kind === 'resale' ? 'ปล่อยต่อสัญญา' : v.kind === 'partner' ? 'พาร์ทเนอร์บริการเสริม' : 'เจ้าของหอพัก/บ้านเช่า'}<br />
            <span className="note">โทร {v.phone} · LINE {v.line_id} · ส่งเมื่อ {fmtTime(v.submitted_at)}</span>
            <div className="imgs">
              {v.card_path && <SecureFile bucket="id-verification" path={v.card_path} label="รูปหน้าบัตร" purpose={`ตรวจตัวตน #${v.id}`} />}
              <SecureFile bucket="id-verification" path={v.selfie_path} label="รูปคู่บัตร" purpose={`ตรวจตัวตน #${v.id}`} />
              {v.doc_path && <SecureFile bucket="id-verification" path={v.doc_path} label="เอกสารแนบ" purpose={`ตรวจตัวตน #${v.id}`} />}
            </div>
            {v.kind === 'partner' && apps.length + later.length === 0 && <div className="alert">ยังไม่มีใบสมัครบริการ อนุมัติแล้วจะยังไม่ขึ้นหน้าบริการเสริม จนกว่าผู้สมัครจะเลือกบริการที่ /services/join</div>}
            {apps.map((p) => (
              <div className="lock open svc-review" key={p.id} style={{ margin: '10px 0' }}>
                <div className="row"><span>สมัครบริการ</span><b>{catName(catOf(cats, p.service), 'th', p.service)}</b></div>
                <div className="row"><span>ชื่อร้าน</span><span>{p.name}</span></div>
                <div className="row"><span>โซน</span><span>{(p.zones ?? []).join(', ')}</span></div>
                <div className="row"><span>ราคา</span><span>{p.price_text ?? '-'}</span></div>
                <div className="row"><span>เบอร์ / LINE ที่แสดง</span><span>{p.phone ?? '-'} / {p.line_id ?? '-'}</span></div>
                {p.facebook && <div className="row"><span>Facebook ที่แสดง</span><span style={{ overflowWrap: 'anywhere' }}><a href={p.facebook} target="_blank" rel="noopener noreferrer">{p.facebook}</a></span></div>}
                <div className="row"><span>รายละเอียด</span><span style={{ whiteSpace: 'pre-wrap' }}>{p.detail ?? '-'}</span></div>
                <div style={{ marginTop: 8 }}><b style={{ fontSize: 14 }}>รูปหน้าร้าน/ผลงานที่ลูกค้าจะเห็น</b>
                  {p.shop_photo || p.work_photos?.length ? <><PartnerPhotos name={p.name} shop={p.shop_photo} work={p.work_photos} /><p className="note" style={{ margin: 0 }}>เอารูปที่ไม่เหมาะออกได้ที่ <a href="/admin?tab=services">แท็บบริการเสริม</a></p></> : <p className="note" style={{ margin: 0 }}>ไม่ได้แนบรูป</p>}</div>
              </div>
            ))}
            {later.length > 0 && <div className="alert">คนนี้มีใบสมัครพาร์ทเนอร์รออยู่: {later.map((p) => p.name).join(', ')} · ตรวจบัตรผ่านแล้ว ไปอนุมัติร้านต่อที่ <a href="/admin?tab=services">แท็บบริการเสริม</a></div>}
            <b style={{ fontSize: 14 }}>เช็กก่อนอนุมัติ</b>
            <ul><li>รูปหน้าบัตรชัด อ่านชื่อและวันหมดอายุได้</li><li>หน้าคนในรูปคู่บัตรตรงกับรูปบนบัตร</li><li>เห็นรหัส <b>{v.code}</b> ในรูป</li><li>ชื่อบนบัตรตรงกับ &quot;{v.full_name}&quot;</li><li>บัตรยังไม่หมดอายุ</li></ul>
            <VerifyReview id={v.id} partner={apps.length > 0} />
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'pay') {
    const ps = must(await sb.from('payments').select('*,requests(status)').eq('status', 'pending').order('created_at'));
    // ใบอื่นที่แนบไฟล์เดียวกัน (slip_hash) ทุกสถานะ
    const hashes = [...new Set((ps ?? []).map((p) => p.slip_hash).filter(Boolean))] as string[];
    const same = hashes.length
      ? must(await sb.from('payments').select('id,status,created_at,payer_id,slip_hash').in('slip_hash', hashes).order('id'))
      : [];
    const pays = (ps ?? []).map((p) => ({
      p,
      dups: (same ?? []).filter((d) => d.slip_hash === p.slip_hash && d.id !== p.id)
        .map((d) => ({ id: d.id, status: d.status, when: fmtTime(d.created_at), samePayer: d.payer_id === p.payer_id })),
    }));
    body = (
      <>
        <SlipOkStatus />
        <div className="box adm"><h2>รอตรวจสลิป ({pays.length})</h2>
          {pays.length === 0 && <p className="note">ไม่มีสลิปรอตรวจ</p>}
          {pays.map(({ p, dups }) => (
            <div className="ord" key={p.id} style={{ display: 'block' }}>
              <b>{baht(p.amount)} บาท</b> · {KIND_TH[p.kind]} · รหัสในเว็บ {p.ref}<br />
              <span className="note">ส่งเมื่อ {fmtTime(p.created_at)} · ระบบตรวจสลิปอัตโนมัติไม่ได้: {p.slip_check?.note ?? 'ระบบตรวจสลิปไม่ตอบ'} · เช็กในแอปธนาคารว่ามียอดนี้เข้าจริง</span>
              {p.recheck_at && <div className="alert lock-a">ระบบจะตรวจใบนี้ซ้ำเองประมาณ {fmtTime(p.recheck_at)} (ตรวจซ้ำไปแล้ว {p.recheck_tries}/5 ครั้ง) · รอก่อนได้ หรือถ้าเห็นยอดเข้าบัญชีแล้วกดอนุมัติได้เลย</div>}
              {p.requests?.status === 'expired' && <div className="alert">การจองนี้หมดเวลาล็อกห้องแล้ว · อนุมัติแล้วระบบจองให้ถ้าห้องยังว่าง ถ้าไม่ว่างผู้จองกดขอคืนเงินได้เต็มจำนวน</div>}
              <div className="imgs"><SecureFile bucket="slips" path={p.slip_path} label="สลิป" purpose={`ตรวจสลิป #${p.id}`} /></div>
              <PaymentReview id={p.id} dups={dups} noFile={p.slip_hash === null} knownRef={p.slip_check?.transRef} />
            </div>
          ))}
        </div>
      </>
    );
  }

  if (tab === 'reports') {
    const rs = must(await sb.from('post_reports')
      .select('id,post_id,reason,detail,created_at,posts(id,dorm_name,poster_name,zone,kind,admin_hidden,status)')
      .eq('status', 'open').order('created_at'));
    type R = { id: number; post_id: number; reason: keyof typeof REPORT_REASONS; detail: string | null; created_at: string;
      posts: { id: number; dorm_name: string; poster_name: string; zone: string; kind: keyof typeof KINDS; admin_hidden: boolean; status: string } | null };
    const byPost = new Map<number, R[]>();
    for (const r of (rs ?? []) as unknown as R[]) byPost.set(r.post_id, [...(byPost.get(r.post_id) ?? []), r]);
    const groups = [...byPost.values()].sort((a, b) => b.length - a.length);
    const recent = must(await sb.from('post_reports').select('post_id,status,admin_note,reviewed_at,posts(dorm_name)')
      .neq('status', 'open').order('reviewed_at', { ascending: false }).limit(10));
    body = (
      <>
        <div className="box"><h2>รายงานที่รอตรวจ ({groups.length} ประกาศ)</h2>
          <p className="note" style={{ marginTop: -6 }}>เรียงจากประกาศที่โดนรายงานหลายคนก่อน · ผู้ลงประกาศไม่เห็นว่าใครรายงาน</p>
          {groups.length === 0 && <p className="note">ไม่มีรายงานค้าง</p>}
          {groups.map((g) => {
            const p = g[0].posts;
            return (
              <div className="adm-row" key={g[0].post_id}>
                <div style={{ flex: 1, minWidth: 260 }}>
                  {p ? <Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> : <b>ประกาศถูกลบแล้ว</b>}
                  {p && <> · {KINDS[p.kind]} · โซน{p.zone} · {p.poster_name}</>}{' '}
                  <span className="pill red">{g.length} รายงาน</span>{p?.admin_hidden && <span className="pill">ซ่อนอยู่แล้ว</span>}
                  <ul className="rep-list">
                    {g.map((r) => <li key={r.id}><b>{REPORT_REASONS[r.reason]}</b>{r.detail ? `: ${r.detail}` : ''} <span className="note">({fmtTime(r.created_at)})</span></li>)}
                  </ul>
                </div>
                {p && <ReportResolve postId={p.id} hidden={p.admin_hidden} />}
              </div>
            );
          })}
        </div>
        {(recent ?? []).length > 0 && (
          <div className="box"><h2>ปิดไปล่าสุด</h2>
            {(recent ?? []).map((r, i) => (
              <div className="adm-row" key={i}><div>
                {(r.posts as unknown as { dorm_name: string } | null)?.dorm_name ?? 'ประกาศถูกลบแล้ว'} · <span className={`pill ${r.status === 'actioned' ? 'red' : ''}`}>{r.status === 'actioned' ? 'ซ่อนประกาศ' : 'ยกเลิกรายงาน'}</span>
                <span className="note"> · {r.reviewed_at && fmtTime(r.reviewed_at)}{r.admin_note ? ` · ${r.admin_note}` : ''}</span>
              </div></div>
            ))}
          </div>
        )}
      </>
    );
  }

  if (tab === 'disputes') {
    const all = sp.f === 'all';
    let q = sb.from('disputes')
      .select('*,payments(id,kind,amount,ref,slip_path,slip_purged_at,refunded_amount,reviewed_at,post_id,request_id,requests(nickname,discount_code,room_id,rooms(room_no,posts(id,kind,dorm_name,poster_name))))')
      .order('created_at', { ascending: !all }).limit(100);
    if (!all) q = q.in('status', ['open', 'investigating']);
    type P = { id: number; kind: keyof typeof PAY_KIND; amount: number; ref: string; slip_path: string; slip_purged_at: string | null; refunded_amount: number; reviewed_at: string; post_id: number | null;
      requests: { nickname: string; discount_code: string | null; rooms: { room_no: string; posts: { id: number; kind: keyof typeof KINDS; dorm_name: string; poster_name: string } | null } | null } | null };
    type D = { id: number; kind: keyof typeof DISPUTE_KINDS; status: keyof typeof DISPUTE_STATUS; detail: string; admin_note: string | null; refund_amount: number | null; refund_ref: string | null; refund_reason: string | null; opened_by: string | null; created_at: string; payments: P | null };
    const list = (must(await q) ?? []) as unknown as D[];
    const ids = [...new Set(list.map((d) => d.opened_by).filter(Boolean))] as string[];
    const people = ids.length ? must(await sb.from('profiles').select('id,nickname,verified_name,phone,line_id').in('id', ids)) : [];
    const who = new Map((people ?? []).map((p) => [p.id, p]));
    body = (
      <div className="box"><h2>{all ? 'ข้อพิพาททั้งหมด (100 ล่าสุด)' : `ข้อพิพาทที่ค้าง (${list.length})`}</h2>
        <p className="note" style={{ marginTop: -6 }}>
          {all ? <Link href="/admin?tab=disputes">ดูเฉพาะที่ค้าง</Link> : <Link href="/admin?tab=disputes&f=all">ดูทั้งหมดรวมที่ปิดแล้ว</Link>}
          {' · '}ทุกการเปลี่ยนสถานะ ระบบส่งข้อความแจ้งผู้ใช้ให้อัตโนมัติ
        </p>
        {list.length === 0 && <p className="note">ไม่มีเรื่องค้าง</p>}
        {list.map((d) => {
          const pay = d.payments; const u = d.opened_by ? who.get(d.opened_by) : null;
          const post = pay?.requests?.rooms?.posts;
          return (
            <div className="adm-row" key={d.id}>
              <div style={{ flex: 1, minWidth: 260 }}>
                <b>เรื่องที่ {d.id}</b> · {DISPUTE_KINDS[d.kind]} <span className={`pill ${d.status === 'refunded' ? 'ok' : d.status === 'closed' ? '' : 'lockp'}`}>{DISPUTE_STATUS[d.status]}</span><br />
                <span className="note">แจ้งเมื่อ {fmtTime(d.created_at)} · โดย {u ? `${u.verified_name ?? u.nickname ?? '-'} · โทร ${u.phone ?? '-'} · LINE ${u.line_id ?? '-'}` : 'บัญชีถูกลบแล้ว'}</span>
                {d.kind === 'refund' && <div style={{ marginTop: 6 }}><b>เหตุผลที่ขอคืน:</b> {isRefundReason(d.refund_reason) ? REFUND_REASONS[d.refund_reason] : 'ไม่ได้ระบุ (แจ้งก่อนมีช่องเหตุผล)'}</div>}
                {d.detail !== '-' && <p className="desc" style={{ margin: '6px 0' }}>{d.detail}</p>}
                {pay ? <div className="note">
                  รายการ: {PAY_KIND[pay.kind]} {baht(pay.amount)} บาท · อ้างอิง {pay.ref} · อนุมัติ {fmtTime(pay.reviewed_at)}
                  {pay.requests?.discount_code && <> · รหัสการจอง <Link href={`/admin?tab=bookings&q=${pay.requests.discount_code}`}><b>{pay.requests.discount_code}</b></Link></>}
                  {pay.refunded_amount > 0 && ` · คืนไปแล้ว ${baht(pay.refunded_amount)} บาท`}
                  {post && <> · <Link href={`/p/${post.id}`}>{post.dorm_name}</Link> {post.kind === 'house' ? 'หลัง' : 'ห้อง'} {pay.requests?.rooms?.room_no} (ผู้ลงประกาศ {post.poster_name}, ผู้ขอ {pay.requests?.nickname})</>}
                </div> : <div className="note">ไม่พบรายการชำระ</div>}
                {pay && !pay.slip_purged_at && <div className="imgs"><SecureFile bucket="slips" path={pay.slip_path} label="สลิป" purpose={`ตรวจข้อพิพาท #${d.id}`} /></div>}
                {d.admin_note && <div className="note">บันทึกทีมงาน: {d.admin_note}{d.refund_ref ? ` · เลขอ้างอิงคืนเงิน ${d.refund_ref}` : ''}</div>}
                {d.opened_by && <Link className="note" href={`/admin?tab=support&u=${d.opened_by}`}>เปิดแชตกับผู้แจ้ง</Link>}
              </div>
              {(d.status === 'open' || d.status === 'investigating') &&
                <DisputeActions id={d.id} status={d.status} maxRefund={pay ? pay.amount - pay.refunded_amount : 0} />}
            </div>
          );
        })}
      </div>
    );
  }

  if (tab === 'pdpa') {
    const [logs, purges, users, admins] = (await Promise.all([
      sb.from('file_access_log').select('*').order('at', { ascending: false }).limit(100),
      sb.from('admin_log').select('at,detail').eq('action', 'pdpa_purge').order('at', { ascending: false }).limit(1),
      sp.q ? sb.rpc('admin_list_users', { p_search: sp.q, p_limit: 30 }) : { data: [], error: null },
      sb.rpc('admin_list_users', { p_search: '', p_limit: 200 }),
    ])).map((r) => must(r as { data: any[] | null; error: { message?: string } | null })); // eslint-disable-line @typescript-eslint/no-explicit-any
    type U = { id: string; email: string; role: string; verified_name: string | null; posts: number; created_at: string };
    const email = new Map(((admins ?? []) as U[]).map((u) => [u.id, u.email]));
    const last = purges?.[0] as { at: string; detail: { cards?: number; selfies: number; docs: number; slips: number; orphans?: number } } | undefined;
    const BUCKET_TH: Record<string, string> = { 'id-verification': 'รูปบัตร/เอกสาร', slips: 'สลิป' };
    body = (
      <>
        <div className="box"><h2>การเก็บและลบไฟล์ส่วนบุคคล</h2>
          <Rows3 rows={[
            ['รูปคู่บัตรและเอกสารแนบ', RETENTION.verified],
            ['สลิปโอนเงิน', `${RETENTION.slip} (ถ้ามีข้อพิพาทค้าง จะรอจนปิดเรื่อง)`],
            ['ไฟล์ที่ส่งไม่สำเร็จ', RETENTION.orphan],
          ]} />
          <p className="note">ระบบตรวจทุกวันตอน 03:00 · ครั้งล่าสุด {last ? `${fmtTime(last.at)} ลบรูปบัตร ${(last.detail.cards ?? 0) + last.detail.selfies}, เอกสาร ${last.detail.docs}, สลิป ${last.detail.slips}, ไฟล์ที่ส่งไม่สำเร็จ ${last.detail.orphans ?? 0} ไฟล์` : 'ยังไม่มีไฟล์ครบกำหนด'}</p>
        </div>

        <div className="box"><h2>ส่งออก / ลบข้อมูลตามคำขอเจ้าของ</h2>
          <p className="note" style={{ marginTop: -6 }}>ใช้เมื่อผู้ใช้ขอดูข้อมูลของตัวเอง หรือขอให้ลบบัญชี (ตรวจให้แน่ใจก่อนว่าคนขอเป็นเจ้าของบัญชีจริง เช่น ขอผ่านอีเมลที่ใช้สมัคร)</p>
          <form className="adm-act" style={{ marginBottom: 10 }}>
            <input type="hidden" name="tab" value="pdpa" />
            <input name="q" defaultValue={sp.q} placeholder="ค้นหาอีเมล ชื่อ หรือเบอร์" style={{ maxWidth: 300 }} />
            <button className="btn sec">ค้นหา</button>
          </form>
          {sp.q && ((users ?? []) as U[]).length === 0 && <p className="note">ไม่พบผู้ใช้</p>}
          {((users ?? []) as U[]).map((u) => (
            <div className="adm-row" key={u.id}>
              <div><b>{u.email}</b> {u.role === 'admin' && <span className="pill ok">แอดมิน</span>}<br />
                <span className="note">{u.verified_name ? `${u.verified_name} · ` : ''}ประกาศ {u.posts} · สมัคร {fmtTime(u.created_at)}</span></div>
              <div className="adm-act"><Link className="btn sec" href={`/admin?tab=users&u=${u.id}`}>ดูข้อมูลทั้งหมด</Link>
                <PdpaUserTools userId={u.id} email={u.email} isAdmin={u.role === 'admin'} isSelf={u.id === user!.id} /></div>
            </div>
          ))}
        </div>

        <div className="box"><h2>ประวัติการเปิดดูไฟล์ส่วนบุคคล (100 ครั้งล่าสุด)</h2>
          {(logs ?? []).length === 0 && <p className="note">ยังไม่มีการเปิดดู</p>}
          {(logs ?? []).length > 0 && (
            <div className="tbl-x"><table className="rooms-t"><thead><tr><th>เวลา</th><th>แอดมิน</th><th>ไฟล์</th><th>ของผู้ใช้</th><th>เพื่อ</th></tr></thead>
              <tbody>{(logs ?? []).map((l) => (
                <tr key={l.id}><td>{fmtTime(l.at)}</td><td>{email.get(l.admin_id) ?? '-'}</td><td>{BUCKET_TH[l.bucket] ?? l.bucket}</td>
                  <td>{l.owner_id ? email.get(l.owner_id) ?? l.owner_id.slice(0, 8) : '-'}</td><td>{l.purpose}</td></tr>
              ))}</tbody></table></div>
          )}
        </div>
      </>
    );
  }

  if (tab === 'posts') {
    let q = sb.from('posts').select('id,kind,dorm_name,poster_name,zone,status,admin_hidden,admin_reason,created_at,status_confirmed_at,owner_id,rooms(id)')
      .order('created_at', { ascending: false }).limit(100);
    q = sp.f === 'closed' ? q.eq('status', 'closed') : q.neq('status', 'closed');
    if (sp.f === 'hidden') q = q.eq('admin_hidden', true);
    if (sp.q) q = q.ilike('dorm_name', `%${sp.q}%`);
    const [pRes, { data: cs }] = await Promise.all([q, sb.from('app_settings').select('status_confirm_days').maybeSingle()]);
    const posts = must(pRes);
    const days = Number(cs?.status_confirm_days) || CONFIRM_DAYS_DEFAULT;
    body = (
      <div className="box"><h2>ประกาศ</h2>
        <form className="adm-act" style={{ marginBottom: 10 }}>
          <input type="hidden" name="tab" value="posts" />
          <input name="q" defaultValue={sp.q} placeholder="ค้นหาชื่อหอ" style={{ maxWidth: 260 }} />
          <select name="f" defaultValue={sp.f ?? ''} style={{ maxWidth: 200 }}><option value="">ทั้งหมด</option><option value="hidden">เฉพาะที่แอดมินซ่อน</option><option value="closed">เจ้าของปิดแล้ว</option></select>
          <button className="btn sec">ค้นหา</button>
        </form>
        {(posts ?? []).length === 0 && <p className="note">ไม่พบประกาศ</p>}
        {(posts ?? []).map((p) => (
          <div className="adm-row" key={p.id}>
            <div>
              <Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> · {KINDS[p.kind as keyof typeof KINDS]} · โซน{p.zone} · {(p.rooms as unknown[]).length} {p.kind === 'house' ? 'หลัง' : 'ห้อง'}<br />
              <span className="note">ผู้ลงประกาศ {p.poster_name} · ลงเมื่อ {fmtTime(p.created_at)}</span><br />
              {p.admin_hidden ? <span className="pill red">แอดมินซ่อน · {p.admin_reason}</span>
                : p.status === 'closed' ? <span className="pill">เจ้าของปิดแล้ว (เปิดกลับเองได้)</span>
                : p.status === 'hidden' ? <span className="pill">ปิดชั่วคราว</span>
                : confirmState(p.status_confirmed_at, days).expired ? <span className="pill lockp">ส่วนตัว · เจ้าของไม่ได้ยืนยันสถานะห้องเกิน {days} วัน</span>
                : <span className="pill ok">แสดงอยู่</span>}
            </div>
            <div className="adm-act" style={{ alignItems: 'flex-start' }}>
              <Link className="btn sec" href={`/post/${p.id}/edit`}>แก้ไข</Link>
              <PostModeration postId={p.id} hidden={p.admin_hidden} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'users' && userId) {
    // ดูข้อมูลทั้งหมดของผู้ใช้ 1 คน (ใช้ admin_export_user จึงถูกบันทึกในประวัติทุกครั้งที่เปิด)
    const { data, error } = await sb.rpc('admin_export_user', { p_user: userId });
    const changes = error ? [] : must(await sb.from('profile_changes').select('id,field,old_value,new_value,changed_by,at').eq('user_id', userId).order('at', { ascending: false }).limit(50));
    const FIELD_TH: Record<string, string> = { nickname: 'ชื่อเล่น', phone: 'เบอร์โทร', line_id: 'LINE ID', dorm_name: 'ชื่อหอ', account_type: 'ประเภทบัญชี', verified_name: 'ชื่อตามบัตร' };
    type V = { id: number; kind: string; status: string; full_name: string; phone: string; line_id: string; selfie_path: string | null; card_path: string | null; doc_path: string | null; submitted_at: string; reviewed_at: string | null; reason: string | null };
    type Pay = { id: number; kind: keyof typeof PAY_KIND; amount: number; ref: string; status: string; slip_path: string; slip_purged_at: string | null; refunded_amount: number; created_at: string };
    type X = { account: { id: string; email: string; created_at: string; last_sign_in_at: string | null } | null;
      profile: { role: string; account_type: string | null; dorm_name: string | null; nickname: string | null; phone: string | null; line_id: string | null; verified_name: string | null; verify_status: string; banned_at: string | null; ban_reason: string | null; bill_until: string | null;
        birth_date?: string | null; terms_accepted_at?: string | null; guardian_consent_at?: string | null };
      verifications: V[]; posts: { id: number; dorm_name: string; status: string; kind: string; created_at: string; admin_hidden: boolean }[];
      requests_made: unknown[]; payments: Pay[]; disputes: unknown[]; reports_made: unknown[]; reviews: unknown[]; support_messages: unknown[] };
    const x = data as X | null;
    const VS: Record<string, string> = { pending: 'รอตรวจ', approved: 'ผ่าน', rejected: 'ไม่ผ่าน' };
    body = error || !x ? <div className="alert red">เปิดข้อมูลไม่ได้: {error ? errText(error) : 'ไม่พบผู้ใช้'}</div> : (
      <>
        <p className="note" style={{ marginTop: 0 }}><Link href="/admin?tab=users">← กลับรายชื่อผู้ใช้</Link> · การเปิดหน้านี้ถูกบันทึกในประวัติแอดมิน</p>
        <div className="box"><h2>{x.account?.email ?? 'ไม่พบบัญชี'}</h2>
          <Rows3 rows={[
            ['ชื่อตามบัตร', x.profile.verified_name ?? '-'],
            ['ชื่อเล่น', x.profile.nickname ?? '-'],
            ['ประเภทบัญชี', ({ seeker: 'หาห้อง', owner: 'เจ้าของหอ/บ้านเช่า', resale: 'ขายต่อสัญญา' } as Record<string, string>)[x.profile.account_type ?? ''] ?? 'ไม่ระบุ'],
            ...(x.profile.dorm_name ? [['ชื่อหอ', x.profile.dorm_name] as [string, string]] : []),
            ['เบอร์โทร', x.profile.phone ?? '-'],
            ['LINE ID', x.profile.line_id ?? '-'],
            ['ยืนยันตัวตน', VS[x.profile.verify_status] ?? 'ยังไม่ยืนยัน'],
            ['วันเกิด', x.profile.birth_date ? fmtDateL('th', x.profile.birth_date) : 'ยังไม่ระบุ'],
            ['ยอมรับเงื่อนไข', x.profile.terms_accepted_at ? `${fmtTime(x.profile.terms_accepted_at)}${x.profile.guardian_consent_at ? ' · อายุไม่ถึง 20 ปี ยืนยันว่าผู้ปกครองยินยอมแล้ว' : ''}` : 'ยังไม่ยอมรับ'],
            ['สมัครเมื่อ', x.account ? fmtTime(x.account.created_at) : '-'],
            ['เข้าใช้ล่าสุด', x.account?.last_sign_in_at ? fmtTime(x.account.last_sign_in_at) : '-'],
            ['สถานะบัญชี', x.profile.banned_at ? `ถูกระงับ (${x.profile.ban_reason})` : 'ปกติ'],
            ['จำนวน', `ประกาศ ${x.posts.length} · จอง ${x.requests_made.length} · จ่ายเงิน ${x.payments.length} · ข้อพิพาท ${x.disputes.length} · ข้อความ ${x.support_messages.length}`],
          ]} />
          <div style={{ marginTop: 10 }}><AdminProfileEdit userId={userId} p={x.profile} /></div>
          <div style={{ marginTop: 10 }}><PdpaUserTools userId={userId} email={x.account?.email ?? ''} isAdmin={x.profile.role === 'admin'} isSelf={userId === user!.id} /></div>
        </div>

        <div className="box adm"><h2>หลักฐานยืนยันตัวตน</h2>
          {x.verifications.length === 0 && <p className="note">ไม่เคยส่งยืนยันตัวตน</p>}
          {x.verifications.map((v) => (
            <div className="adm-row" key={v.id}><div style={{ flex: 1 }}>
              <b>{v.full_name}</b> · {v.kind === 'resale' ? 'ขายต่อสัญญา' : v.kind === 'partner' ? 'พาร์ทเนอร์บริการเสริม' : 'เจ้าของหอ/บ้านเช่า'} <span className={`pill ${v.status === 'approved' ? 'ok' : v.status === 'rejected' ? 'red' : ''}`}>{VS[v.status]}</span><br />
              <span className="note">โทร {v.phone} · LINE {v.line_id} · ส่ง {fmtTime(v.submitted_at)}{v.reviewed_at ? ` · ตรวจ ${fmtTime(v.reviewed_at)}` : ''}{v.reason ? ` · ${v.reason}` : ''}</span>
              <div className="imgs">
                <SecureFile bucket="id-verification" path={v.card_path} label="รูปหน้าบัตร" purpose={`ดูข้อมูลผู้ใช้ (ยืนยันตัวตน #${v.id})`} />
                <SecureFile bucket="id-verification" path={v.selfie_path} label="รูปคู่บัตร" purpose={`ดูข้อมูลผู้ใช้ (ยืนยันตัวตน #${v.id})`} />
                {v.doc_path && <SecureFile bucket="id-verification" path={v.doc_path} label="เอกสารแนบ" purpose={`ดูข้อมูลผู้ใช้ (ยืนยันตัวตน #${v.id})`} />}
              </div>
              {v.status !== 'pending' && <div className="adm-act">
                {v.card_path && <DeleteVerifyFile id={v.id} path={v.card_path} which="card" />}
                {v.selfie_path && <DeleteVerifyFile id={v.id} path={v.selfie_path} which="selfie" />}
                {v.doc_path && <DeleteVerifyFile id={v.id} path={v.doc_path} which="doc" />}
              </div>}
            </div></div>
          ))}
        </div>

        {(changes ?? []).length > 0 && <div className="box"><h2>ประวัติการแก้ข้อมูล</h2>
          <div className="tbl-x"><table className="rooms-t"><thead><tr><th>เวลา</th><th>ช่อง</th><th>ค่าเดิม → ค่าใหม่</th><th>แก้โดย</th></tr></thead>
            <tbody>{(changes ?? []).map((c) => (
              <tr key={c.id}><td>{fmtTime(c.at)}</td><td>{FIELD_TH[c.field] ?? c.field}</td>
                <td>{c.old_value ?? '-'} → <b>{c.new_value ?? '-'}</b></td>
                <td>{c.changed_by === userId ? 'เจ้าของบัญชี' : c.changed_by ? 'แอดมิน' : 'ระบบ'}</td></tr>
            ))}</tbody></table></div>
        </div>}

        {x.posts.length > 0 && <div className="box"><h2>ประกาศ</h2>
          {x.posts.map((p) => <div className="adm-row" key={p.id}><div><Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> · {KINDS[p.kind as keyof typeof KINDS]} · {p.admin_hidden ? 'แอดมินซ่อน' : p.status === 'active' ? 'เปิดอยู่' : p.status === 'hidden' ? 'ปิดชั่วคราว' : 'ปิดแล้ว'} · <span className="note">{fmtTime(p.created_at)}</span></div></div>)}
        </div>}

        {x.payments.length > 0 && <div className="box adm"><h2>การชำระเงิน</h2>
          {x.payments.map((p) => (
            <div className="adm-row" key={p.id}><div>
              <b>{baht(p.amount)} บาท</b> · {PAY_KIND[p.kind]} · {({ pending: 'รอตรวจ', approved: 'อนุมัติ', rejected: 'ไม่อนุมัติ' } as Record<string, string>)[p.status]} · อ้างอิง {p.ref}
              {p.refunded_amount > 0 && ` · คืนแล้ว ${baht(p.refunded_amount)} บาท`}<br />
              <span className="note">{fmtTime(p.created_at)}</span>
              <div className="imgs"><SecureFile bucket="slips" path={p.slip_purged_at ? null : p.slip_path} label="สลิป" purpose={`ดูข้อมูลผู้ใช้ (สลิป #${p.id})`} /></div>
            </div></div>
          ))}
        </div>}
      </>
    );
  }

  if (tab === 'users' && !userId) {
    const users = must(await sb.rpc('admin_list_users', { p_search: sp.q ?? '', p_limit: 100 })) as { id: string; email: string; role: string; verify_status: string; verified_name: string | null; banned_at: string | null; ban_reason: string | null; created_at: string; last_sign_in_at: string | null; posts: number; mfa: boolean }[] | null;
    body = (
      <div className="box"><h2>ผู้ใช้</h2>
        <form className="adm-act" style={{ marginBottom: 10 }}>
          <input type="hidden" name="tab" value="users" />
          <input name="q" defaultValue={sp.q} placeholder="ค้นหาอีเมล ชื่อ หรือเบอร์" style={{ maxWidth: 300 }} />
          <button className="btn sec">ค้นหา</button>
        </form>
        {(users ?? []).length === 0 && <p className="note">ไม่พบผู้ใช้</p>}
        {(users ?? []).map((u) => (
          <div className="adm-row" key={u.id}>
            <div>
              <b>{u.email}</b> {u.role === 'admin' && <span className="pill ok">แอดมิน{u.mfa ? ' · ตั้ง 2FA แล้ว' : ' · ยังไม่ตั้ง 2FA'}</span>}
              {u.banned_at && <span className="pill red">ถูกระงับ · {u.ban_reason}</span>}<br />
              <span className="note">
                {u.verified_name ? `ชื่อตามบัตร ${u.verified_name} · ` : ''}ยืนยันตัวตน: {({ none: 'ยังไม่ยืนยัน', pending: 'รอตรวจ', approved: 'ผ่านแล้ว', rejected: 'ไม่ผ่าน' } as Record<string, string>)[u.verify_status]}
                {' · '}ประกาศ {u.posts} · สมัคร {fmtTime(u.created_at)}{u.last_sign_in_at ? ` · ล็อกอินล่าสุด ${fmtTime(u.last_sign_in_at)}` : ''}
              </span>
            </div>
            <div className="adm-act">
              <Link className="btn sec" href={`/admin?tab=users&u=${u.id}`}>ดูข้อมูลทั้งหมด</Link>
              <UserActions userId={u.id} banned={!!u.banned_at} role={u.role} isSelf={u.id === user!.id} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'support') {
    const list = (must(threads) ?? []) as { user_id: string; email: string; banned: boolean; last_body: string; last_at: string; last_from_admin: boolean; unread: number }[];
    let cur: { user_id: string; email: string; banned: boolean } | undefined = list.find((t) => t.user_id === userId);
    if (!cur && userId) {
      // ยังไม่เคยคุยกัน (เปิดจากข้อพิพาท): แอดมินเริ่มทักก่อนได้
      const p = must(await sb.from('profiles').select('id,nickname,verified_name,banned_at').eq('id', userId).maybeSingle());
      if (p) cur = { user_id: p.id, email: p.verified_name ?? p.nickname ?? 'ผู้ใช้', banned: !!p.banned_at };
    }
    const msgs = cur ? await supportThread(sb, cur.user_id) : [];
    body = (
      <div className="box"><h2>ข้อความช่วยเหลือ</h2>
        {/* หน้ารายการห้อง: ดึงใหม่ทุก 15 วิ ให้ห้อง/ตัวนับยังไม่อ่านขึ้นเอง · ในห้องแชทใช้ polling ของ SupportReply แทน */}
        {!cur && <AutoRefresh />}
        {list.length === 0 && <p className="note">ยังไม่มีข้อความ</p>}
        {cur ? (
          <>
            <Link href="/admin?tab=support">← กลับรายการ</Link>
            <h3 style={{ marginTop: 8 }}>{cur.email} {cur.banned && <span className="pill red">ถูกระงับ</span>}</h3>
            <SupportReply key={cur.user_id} userId={cur.user_id} messages={msgs} />
          </>
        ) : list.map((t) => (
          <div className="adm-row" key={t.user_id}>
            <div>
              <b>{t.email}</b> {t.banned && <span className="pill red">ถูกระงับ</span>} {Number(t.unread) > 0 && <span className="pill lockp">ยังไม่ได้อ่าน {t.unread}</span>}<br />
              <span className="note">{t.last_from_admin ? 'คุณ: ' : ''}{t.last_body.slice(0, 80)} · {fmtTime(t.last_at)}</span>
            </div>
            <Link className="btn sec" href={`/admin?tab=support&u=${t.user_id}`}>เปิดอ่าน / ตอบ</Link>
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'reviews') {
    // รายงานรีวิวที่รอตรวจ จัดกลุ่มตามรีวิว (ลิงก์จากกระดิ่งแอดมินชี้มาแท็บนี้)
    const [rrRes, rvRes] = await Promise.all([
      sb.from('review_reports')
        .select('id,review_id,reason,detail,created_at,reviews(id,post_id,subject_id,post_label,stars,body,hidden,owner_reply)')
        .eq('status', 'open').order('created_at'),
      sb.from('reviews').select('id,subject_id,post_label,stars,body,hidden,created_at,owner_reply,owner_reply_at').order('created_at', { ascending: false }).limit(100),
    ]);
    const rrs = must(rrRes);
    const reviews = must(rvRes);
    type RR = { id: number; review_id: number; reason: keyof typeof REVIEW_REPORT_REASONS; detail: string | null; created_at: string;
      reviews: { id: number; post_id: number | null; subject_id: string; post_label: string | null; stars: number; body: string; hidden: boolean; owner_reply: string | null } | null };
    const byRv = new Map<number, RR[]>();
    for (const r of (rrs ?? []) as unknown as RR[]) byRv.set(r.review_id, [...(byRv.get(r.review_id) ?? []), r]);
    const rvGroups = [...byRv.values()].sort((a, b) => b.length - a.length);
    const reasonL = (k: keyof typeof REVIEW_REPORT_REASONS) => (lang === 'en' ? REVIEW_REPORT_EN[k] : REVIEW_REPORT_REASONS[k]) ?? k;
    const reportBox = (
      <div className="box"><h2>{t(`รายงานรีวิวที่รอตรวจ (${rvGroups.length} รีวิว)`, `Reported reviews pending (${rvGroups.length})`)}</h2>
        <p className="note" style={{ marginTop: -6 }}>{t('เรียงจากรีวิวที่โดนรายงานหลายคนก่อน · ผู้เขียนรีวิวไม่เห็นว่าใครรายงาน · ระบบไม่ซ่อนเอง แอดมินตัดสินทุกเรื่อง', 'Most-reported first · reviewers cannot see who reported · nothing is hidden automatically; admins decide every case')}</p>
        {rvGroups.length === 0 && <p className="note">{t('ไม่มีรายงานค้าง', 'No open reports')}</p>}
        {rvGroups.map((g) => {
          const rv = g[0].reviews;
          return (
            <div className="adm-row" key={g[0].review_id}>
              <div style={{ flex: 1, minWidth: 260 }}>
                {rv ? <><span className="stars">{'★'.repeat(rv.stars)}</span> · <Link href={`/u/${rv.subject_id}#rv${rv.id}`}><b>{rv.post_label ?? t(`รีวิวที่ ${rv.id}`, `Review ${rv.id}`)}</b></Link></>
                  : <b>{t('รีวิวถูกลบแล้ว', 'Review deleted')}</b>}{' '}
                <span className="pill red">{t(`${g.length} รายงาน`, `${g.length} report${g.length > 1 ? 's' : ''}`)}</span>{rv?.hidden && <span className="pill">{t('ซ่อนอยู่แล้ว', 'Already hidden')}</span>}
                {rv && <><br /><span style={{ whiteSpace: 'pre-wrap' }}>{rv.body}</span></>}
                {rv?.owner_reply && <div className="rv-reply"><b>{t('ตอบกลับจากผู้ลงประกาศ', 'Reply from the poster')}</b><p>{rv.owner_reply}</p></div>}
                <ul className="rep-list">
                  {g.map((r) => <li key={r.id}><b>{reasonL(r.reason)}</b>{r.detail ? `: ${r.detail}` : ''} <span className="note">({fmtTime(r.created_at)})</span></li>)}
                </ul>
              </div>
              {rv && <ReviewReportResolve reviewId={rv.id} hidden={rv.hidden} />}
            </div>
          );
        })}
      </div>
    );
    body = (
      <>{reportBox}
      <div className="box"><h2>{t('รีวิว', 'Reviews')}</h2>
        {(reviews ?? []).length === 0 && <p className="note">{t('ยังไม่มีรีวิว', 'No reviews yet')}</p>}
        {(reviews ?? []).map((r) => (
          <div className="adm-row" key={r.id}>
            <div>
              <span className="stars">{'★'.repeat(r.stars)}</span> · <Link href={`/u/${r.subject_id}#rv${r.id}`}>{r.post_label ?? `รีวิวที่ ${r.id}`}</Link>
              {r.hidden && <span className="pill red">ซ่อนอยู่</span>}<br />
              <span>{r.body}</span><br /><span className="note">{fmtTime(r.created_at)}</span>
              {r.owner_reply && <div className="rv-reply"><b>ตอบกลับจากผู้ลงประกาศ</b> <span className="note">{r.owner_reply_at && fmtTime(r.owner_reply_at)}</span><p>{r.owner_reply}</p></div>}
            </div>
            <ReviewToggle id={r.id} hidden={r.hidden} hasReply={!!r.owner_reply} />
          </div>
        ))}
      </div>
      </>
    );
  }

  if (tab === 'terms') {
    const bt = must(await sb.from('blocked_terms').select('id,term,kind,active,created_at').order('active', { ascending: false }).order('term'));
    body = (
      <div className="box"><h2>{t('คำต้องห้าม (กันสแปมการพนัน/เว็บภายนอก)', 'Blocked terms (gambling / outside-site spam)')}</h2>
        <BlockedTerms items={(bt ?? []) as BlockedTerm[]} />
      </div>
    );
  }

  if (tab === 'settings') {
    const s = must(await sb.from('app_settings').select('*').single());
    body = (
      <div className="box"><h2>ตั้งค่าระบบ</h2>
        <p className="note" style={{ marginTop: -6 }}>เปลี่ยนแล้วมีผลกับการจองใหม่ทันที · การจองที่รอชำระอยู่ยังใช้ยอดเดิม · ทุกการแก้ไขบันทึกในแท็บ &quot;ประวัติ&quot;</p>
        <SettingsForm s={s as Settings} />
      </div>
    );
  }

  if (tab === 'theme') {
    const th = must(await sb.from('site_theme').select('primary_color,hero_title,hero_sub,hero_path').maybeSingle());
    body = (
      <div className="box"><h2>หน้าตาเว็บ</h2>
        <p className="note" style={{ marginTop: -6 }}>เปลี่ยนสี รูปหน้าแรก และข้อความหน้าแรกได้เอง กดบันทึกแล้วเว็บเปลี่ยนทันที ทุกการแก้ไขเก็บไว้ในแท็บ &quot;ประวัติ&quot;</p>
        <ThemeForm t={(th as SiteTheme | null) ?? { primary_color: DEFAULT_THEME.color, hero_title: null, hero_sub: null, hero_path: null }} />
      </div>
    );
  }

  if (tab === 'roomlog') {
    const postId = rowId(sp.post);
    let q = sb.from('room_status_log').select('*').order('changed_at', { ascending: false }).limit(200);
    if (postId) q = q.eq('post_id', postId);
    const logs = (must(await q) ?? []) as RoomLog[];
    const postIds = [...new Set(logs.map((l) => l.post_id).filter((x): x is number => !!x))];
    const reqIds = [...new Set(logs.map((l) => l.request_id).filter((x): x is number => !!x))];
    const [{ data: ps }, { data: rq }] = await Promise.all([
      postIds.length ? sb.from('posts').select('id,dorm_name,poster_name,kind').in('id', postIds) : Promise.resolve({ data: [] as { id: number; dorm_name: string; poster_name: string; kind: string }[] }),
      reqIds.length ? sb.from('requests').select('id,nickname').in('id', reqIds) : Promise.resolve({ data: [] as { id: number; nickname: string }[] }),
    ]);
    const postOf = new Map((ps ?? []).map((x) => [x.id, x]));
    const nick = new Map((rq ?? []).map((x) => [x.id, x.nickname]));
    const ST: Record<string, string> = { available: 'ว่าง', reserved: 'ติดจอง', rented: 'เต็ม' };
    body = (
      <div className="box adm"><h2>ประวัติสถานะห้อง {postId ? `(ประกาศ #${postId})` : '(200 รายการล่าสุด)'}</h2>
        <p className="note" style={{ marginTop: -6 }}>ทุกครั้งที่สถานะห้องเปลี่ยน ไม่ว่าเจ้าของโพสต์ แอดมิน หรือระบบเปลี่ยน · เทียบเวลาที่ลูกค้าจอง และเวลาที่ห้องขึ้นติดจอง{postId && <> · <Link href="/admin?tab=roomlog">ดูทั้งหมด</Link></>}</p>
        {logs.length === 0 && <p className="note">ยังไม่มีประวัติ</p>}
        {logs.length > 0 && <div style={{ overflowX: 'auto' }}><table className="rooms-t"><thead><tr>
          <th>เปลี่ยนเมื่อ</th><th>ประกาศ / ห้อง</th><th>สถานะ</th><th>โดย</th><th>เหตุผล</th><th>ลูกค้าจองเมื่อ</th><th>ขึ้นติดจองเมื่อ</th><th>หลังติดจอง</th>
        </tr></thead><tbody>
          {logs.map((l) => {
            const po = l.post_id ? postOf.get(l.post_id) : null;
            const h = l.old_status === 'reserved' ? hoursAfter(l.reserved_at, l.changed_at) : null;
            return (
              <tr key={l.id}>
                <td>{fmtTime(l.changed_at)}</td>
                <td>{po ? <Link href={`/admin?tab=roomlog&post=${po.id}`}>{po.dorm_name}</Link> : '-'} · {po?.kind === 'house' ? 'หลัง' : 'ห้อง'} {l.room_no ?? '-'}</td>
                <td>{ST[l.old_status] ?? l.old_status} → <b>{ST[l.new_status] ?? l.new_status}</b></td>
                <td>{ROOM_ACTOR[l.actor]}{l.actor === 'owner' && po ? ` (${po.poster_name})` : ''}{l.changed_by && l.actor !== 'system' && <> · <Link href={`/admin?tab=users&u=${l.changed_by}`}>บัญชี</Link></>}</td>
                <td className="note">{roomLogReason(l)}</td>
                <td>{l.booked_at ? <>{fmtTime(l.booked_at)}{l.request_id && nick.get(l.request_id) ? <span className="note"> · คุณ{nick.get(l.request_id)}</span> : null}</> : '-'}</td>
                <td>{l.reserved_at ? fmtTime(l.reserved_at) : '-'}</td>
                <td>{h !== null ? `${h} ชม.` : '-'}</td>
              </tr>
            );
          })}
        </tbody></table></div>}
      </div>
    );
  }

  if (tab === 'log') {
    const [lRes, uRes] = await Promise.all([
      sb.from('admin_log').select('*').order('at', { ascending: false }).limit(100),
      sb.rpc('admin_list_users', { p_search: '', p_limit: 200 }),
    ]);
    const logs = must(lRes);
    const email = new Map(((uRes.data ?? []) as { id: string; email: string }[]).map((u) => [u.id, u.email]));
    body = (
      <div className="box"><h2>ประวัติการทำงานของแอดมิน (100 รายการล่าสุด)</h2>
        {(logs ?? []).length === 0 && <p className="note">ยังไม่มีประวัติ</p>}
        {(logs ?? []).map((l) => (
          <div className="adm-row" key={l.id}>
            <div>
              <b>{ADMIN_ACTIONS[l.action] ?? l.action}</b> · <span className="note">{fmtTime(l.at)} · โดย {l.actor_id ? email.get(l.actor_id) ?? 'บัญชีที่ลบไปแล้ว' : 'ระบบ'} · เป้าหมาย {l.target}</span>
              {l.detail && Object.keys(l.detail).length > 0 && (
                <pre style={{ margin: '4px 0 0', fontSize: 12, whiteSpace: 'pre-wrap', color: 'var(--mute)' }}>{JSON.stringify(l.detail, null, 1)}</pre>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="wrap adm-shell">
      <aside className="adm-side">
        <details className="adm-menu" key={tab}>
          <summary>
            <span className="adm-cur"><Icon name={cur[2]} size={18} /><b>{cur[1]}</b></span>
            {todo > 0 && <span className="n" title="งานที่รอทั้งหมด">{todo}</span>}
            <span className="adm-more">เมนู<Icon name="down" size={16} /></span>
          </summary>
          <AdminNav tab={tab} badge={badge} />
        </details>
        <div className="adm-side-d"><AdminNav tab={tab} badge={badge} /></div>
      </aside>
      <main className="adm-main">
        {tab === 'overview' && <h1>หน้าแอดมิน</h1>}
        {body}
      </main>
    </div>
  );
}

function AdminNav({ tab, badge }: { tab: string; badge: Record<string, number> }) {
  return (
    <nav className="adm-nav" aria-label="เมนูแอดมิน">
      {GROUPS.map((g) => (
        <div key={g.name || 'top'} className="adm-g">
          {g.name && <div className="adm-gh">{g.name}</div>}
          {g.tabs.map(([k, n, ic]) => (
            <Link key={k} href={`/admin?tab=${k}`} className={tab === k ? 'on' : undefined} aria-current={tab === k ? 'page' : undefined}>
              <Icon name={ic} size={17} /><span>{n}</span>{badge[k] ? <span className="n">{badge[k]}</span> : null}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Rows3({ rows }: { rows: [string, string][] }) {
  return <table className="kv"><tbody>{rows.map(([k, v]) => <tr key={k}><th>{k}</th><td style={{ whiteSpace: 'normal' }}>{v}</td></tr>)}</tbody></table>;
}
