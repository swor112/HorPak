import Link from 'next/link';
import { baht } from '@/lib/db';

type N = number;
export type Dash = {
  days: N;
  revenue: { period: N; prev: N; all_time: N; booking_fee: N; legacy: N; auto: N; count: N };
  payments: { pending: N; pending_amount: N; rejected: N };
  refunds: { period: N; count: N };
  reports_open: N;
  disputes_open: N;
  users: { total: N; new: N; new_prev: N; verified: N; banned: N; admins: N };
  verifications: { pending: N; approved: N; rejected: N };
  posts: { active: N; active_rent: N; active_house?: N; active_resale: N; system_hidden: N; admin_hidden: N; new: N; closed: N };
  rooms: { listed: N; available: N; rented: N; locked: N; avg_rent: N | null };
  requests: { new: N; new_prev: N; stpay: N; paid: N; open: N; expired_student: N; expired_closed: N; cancelled: N };
  support: { unread_users: N; messages: N };
  reviews: { count: N; avg: N | null; hidden: N };
  top_zones: { zone: string; requests: N }[];
  daily: { day: string; revenue: N; requests: N; users: N }[];
};

/** บัญชีที่ใช้งาน (admin_active_users): ตอนนี้ = 5 นาทีล่าสุด */
export type Active = { now: N; day: N; week: N; month: N };

export const PERIODS = [7, 30, 90] as const;

const pct = (a: N, b: N) => (b > 0 ? Math.round((a / b) * 100) : null);

/** เทียบกับช่วงก่อนหน้าที่ยาวเท่ากัน */
function Delta({ now, prev }: { now: N; prev: N }) {
  if (prev === 0) return <span className="kd">{now > 0 ? 'ช่วงก่อนหน้าเป็น 0' : 'เท่าช่วงก่อนหน้า'}</span>;
  const d = Math.round(((now - prev) / prev) * 100);
  if (d === 0) return <span className="kd">เท่าช่วงก่อนหน้า</span>;
  return <span className={`kd ${d > 0 ? 'up' : 'down'}`}>{d > 0 ? 'เพิ่มขึ้น' : 'ลดลง'} {Math.abs(d)}% จากช่วงก่อนหน้า</span>;
}

const dayLabel = (s: string) => {
  const [, m, d] = s.split('-').map(Number);
  return `${d}/${m}`;
};

/** กราฟแท่งรายวัน (ชุดข้อมูลเดียว) · ชี้หรือแตะแท่งเพื่อดูค่า */
function DailyBars({ rows, field, unit, money }: { rows: Dash['daily']; field: 'revenue' | 'requests'; unit: string; money?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r[field]));
  const total = rows.reduce((s, r) => s + r[field], 0);
  const step = Math.ceil(rows.length / 7);
  const fmt = (v: N) => (money ? `${baht(v)} บาท` : `${v} ${unit}`);
  return (
    <div>
      <div className="bars" role="img" aria-label={`รวม ${fmt(total)} ใน ${rows.length} วัน`}>
        {rows.map((r) => (
          <div key={r.day} className="bar-c" tabIndex={0} data-tip={`${dayLabel(r.day)}: ${fmt(r[field])}`}>
            <div className="bar" style={{ height: `${(r[field] / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="bars-x">
        {rows.map((r, i) => <span key={r.day}>{i % step === 0 || i === rows.length - 1 ? dayLabel(r.day) : ''}</span>)}
      </div>
      <div className="note" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>สูงสุดต่อวัน {fmt(Math.max(...rows.map((r) => r[field])))}</span>
        <span>รวม {fmt(total)}</span>
      </div>
      <details className="tbl-view"><summary>ดูเป็นตาราง</summary>
        <table className="rooms-t"><thead><tr><th>วันที่</th><th>{money ? 'รายได้ (บาท)' : unit}</th></tr></thead>
          <tbody>{[...rows].reverse().map((r) => <tr key={r.day}><td>{dayLabel(r.day)}</td><td>{money ? baht(r[field]) : r[field]}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}

function Tile({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string }) {
  const body = <><span className="kl">{label}</span><b className="kv">{value}</b>{sub}</>;
  return href ? <Link href={href} className="kt link">{body}</Link> : <div className="kt">{body}</div>;
}

/** แถวตัวเลขแบบรายการ (ป้าย ... ค่า) */
function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return <table className="kv"><tbody>{rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>;
}

export default function Overview({ d, active }: { d: Dash; active?: Active | null }) {
  const rq = d.requests;
  const todo = [
    { n: d.verifications.pending, label: 'ตัวตนรอตรวจ', href: '/admin?tab=verify' },
    { n: d.payments.pending, label: `สลิปรอตรวจ${d.payments.pending ? ` (${baht(d.payments.pending_amount)} บาท)` : ''}`, href: '/admin?tab=pay' },
    { n: d.reports_open, label: 'ประกาศถูกรายงาน', href: '/admin?tab=reports' },
    { n: d.disputes_open, label: 'ข้อพิพาท / ขอเงินคืน', href: '/admin?tab=disputes' },
    { n: d.support.unread_users, label: 'ข้อความยังไม่ได้ตอบ', href: '/admin?tab=support' },
  ];
  const lost = rq.expired_student + rq.cancelled + rq.expired_closed;
  const zoneMax = Math.max(1, ...d.top_zones.map((z) => z.requests));

  return (
    <>
      <div className="box">
        <h2>งานที่รอแอดมิน</h2>
        {todo.every((t) => t.n === 0)
          ? <p className="note" style={{ marginTop: -6 }}>ไม่มีงานค้าง</p>
          : <div className="todo">{todo.filter((t) => t.n > 0).map((t) => <Link key={t.href + t.label} href={t.href}><b>{t.n}</b>{t.label}</Link>)}</div>}
      </div>

      {active && (
        <div className="ktiles">
          <Tile label="กำลังใช้งานตอนนี้" value={`${active.now} บัญชี`} sub={<span className="kd">เข้าเว็บใน 5 นาทีล่าสุด · จากทั้งหมด {d.users.total} บัญชี</span>} />
          <Tile label="ใช้งานใน 24 ชม." value={`${active.day} บัญชี`} />
          <Tile label="ใช้งานใน 7 วัน" value={`${active.week} บัญชี`} />
          <Tile label="ใช้งานใน 30 วัน" value={`${active.month} บัญชี`} />
        </div>
      )}

      <div className="ktiles">
        <Tile label={`รายได้ ${d.days} วัน`} value={`${baht(d.revenue.period)} ฿`} sub={<Delta now={d.revenue.period} prev={d.revenue.prev} />} />
        <Tile label={`การจองใหม่ ${d.days} วัน`} value={rq.new} sub={<Delta now={rq.new} prev={rq.new_prev} />} href="/admin?tab=bookings" />
        <Tile label={`ผู้ใช้ใหม่ ${d.days} วัน`} value={d.users.new} sub={<Delta now={d.users.new} prev={d.users.new_prev} />} />
        <Tile label="ประกาศที่แสดงอยู่" value={d.posts.active} sub={<span className="kd">หอ {d.posts.active_rent} · บ้าน {d.posts.active_house ?? 0} · ขายต่อ {d.posts.active_resale}</span>} href="/admin?tab=posts" />
      </div>

      <div className="dash2">
        <div className="box"><h2>รายได้รายวัน</h2><DailyBars rows={d.daily} field="revenue" unit="บาท" money /></div>
        <div className="box"><h2>รายได้แยกตามประเภท</h2>
          <Rows rows={[
            ['ค่าจองห้อง 3%', `${baht(d.revenue.booking_fee)} บาท`],
            ...(d.revenue.legacy ? [['ค่าบริการแบบเก่า (ยกเลิกแล้ว)', `${baht(d.revenue.legacy)} บาท`] as [string, string]] : []),
            ['สลิปที่อนุมัติในช่วงนี้', `${d.revenue.count} ใบ (ระบบตรวจอัตโนมัติ ${d.revenue.auto} ใบ)`],
            ['สลิปที่ไม่อนุมัติในช่วงนี้', `${d.payments.rejected} ใบ`],
            ['คืนเงินในช่วงนี้', d.refunds.period ? `${baht(d.refunds.period)} บาท (${d.refunds.count} รายการ)` : '-'],
            ['รายได้สุทธิหลังหักคืนเงิน', `${baht(d.revenue.period - d.refunds.period)} บาท`],
            ['รายได้ทั้งหมดตั้งแต่เปิดเว็บ', `${baht(d.revenue.all_time)} บาท`],
          ]} />
        </div>
      </div>

      <div className="dash2">
        <div className="box"><h2>การจองรายวัน</h2><DailyBars rows={d.daily} field="requests" unit="การจอง" /></div>
        <div className="box"><h2>การจองไปถึงไหน ({d.days} วัน)</h2>
          {rq.new === 0 ? <p className="note" style={{ marginTop: -6 }}>ยังไม่มีการจองในช่วงนี้</p> : <>
            <div className="funnel">
              {[
                ['กดจอง', rq.new],
                ['ชำระค่าจองแล้ว', rq.paid],
                ['ยังจองอยู่ (ไม่ถูกยกเลิก)', rq.open],
              ].map(([k, v]) => (
                <div key={k as string}>
                  <div className="fl"><span>{k}</span><b>{v} <small>({pct(v as N, rq.new)}%)</small></b></div>
                  <div className="ft"><div style={{ width: `${pct(v as N, rq.new)}%` }} /></div>
                </div>
              ))}
            </div>
            <p className="note">ไม่สำเร็จ {lost} การจอง</p>
          </>}
          <Rows rows={[
            ['ไม่ชำระค่าจองทันเวลา', rq.expired_student],
            ['ผู้จองยกเลิกก่อนชำระ', rq.cancelled],
            ['ห้องไม่ว่าง / ประกาศปิด', rq.expired_closed],
            ['ตอนนี้กำลังรอชำระค่าจอง', rq.stpay],
          ]} />
        </div>
      </div>

      <div className="dash3">
        <div className="box"><h2>ห้องพัก</h2>
          <Rows rows={[
            ['ห้องในประกาศที่แสดงอยู่', d.rooms.listed],
            ['ยังว่าง', d.rooms.available],
            ['มีคนกำลังชำระค่าจอง', d.rooms.locked],
            ['ให้เช่าแล้ว (ทั้งหมด)', d.rooms.rented],
            ['ค่าเช่าเฉลี่ย (หอ + บ้านเช่า)', d.rooms.avg_rent ? `${baht(d.rooms.avg_rent)} บาท` : '-'],
            [`ประกาศใหม่ ${d.days} วัน`, d.posts.new],
            ['ประกาศที่แอดมินซ่อน', d.posts.admin_hidden],
          ]} />
        </div>
        <div className="box"><h2>ผู้ใช้</h2>
          <Rows rows={[
            ['ผู้ใช้ทั้งหมด', d.users.total],
            ['ผู้ลงประกาศที่ยืนยันตัวตนแล้ว', d.users.verified],
            [`ยืนยันตัวตนผ่าน ${d.days} วัน`, d.verifications.approved],
            [`ยืนยันตัวตนไม่ผ่าน ${d.days} วัน`, d.verifications.rejected],
            ['บัญชีที่ถูกระงับ', d.users.banned],
            ['แอดมิน', d.users.admins],
          ]} />
        </div>
        <div className="box"><h2>โซนที่มีคนจองมากสุด</h2>
          {d.top_zones.length === 0 ? <p className="note" style={{ marginTop: -6 }}>ยังไม่มีการจองในช่วงนี้</p> : (
            <div className="funnel">
              {d.top_zones.map((z) => (
                <div key={z.zone}>
                  <div className="fl"><span>{z.zone}</span><b>{z.requests}</b></div>
                  <div className="ft"><div style={{ width: `${(z.requests / zoneMax) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}
          <h3 style={{ marginTop: 16 }}>รีวิว</h3>
          <Rows rows={[
            ['คะแนนเฉลี่ย', d.reviews.avg ? `${d.reviews.avg} / 5` : '-'],
            ['รีวิวที่แสดงอยู่', d.reviews.count],
            ['รีวิวที่ซ่อน', d.reviews.hidden],
            [`ข้อความถึงทีมงาน ${d.days} วัน`, d.support.messages],
          ]} />
        </div>
      </div>
    </>
  );
}
