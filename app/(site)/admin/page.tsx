import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/supabase/server';
import { baht, fmtTime, type Settings } from '@/lib/db';
import { KINDS } from '@/lib/config';
import { PaymentReview, VerifyReview } from './Review';
import { PostModeration, ReviewToggle, SettingsForm, SupportReply, UserActions } from './AdminActions';
import MfaGate from './MfaGate';
import ThemeForm from './ThemeForm';
import Overview, { PERIODS, type Dash } from './Overview';
import { DEFAULT_THEME, type SiteTheme } from '@/lib/theme';

export const dynamic = 'force-dynamic';

const KIND_TH: Record<string, string> = { owner_cycle: 'เจ้าของหอ · รอบ 30 วัน', resale_fee: 'ขายต่อสัญญา', student_fee: 'นักศึกษา' };
const ACTION_TH: Record<string, string> = {
  verify_approve: 'อนุมัติตัวตน', verify_reject: 'ไม่อนุมัติตัวตน', payment_approve: 'อนุมัติสลิป', payment_reject: 'ไม่อนุมัติสลิป',
  settings_update: 'แก้ตั้งค่าระบบ', post_hide: 'ซ่อนประกาศ', post_unhide: 'เปิดประกาศคืน', post_delete: 'ลบประกาศ',
  review_hide: 'ซ่อนรีวิว', review_unhide: 'เปิดรีวิวคืน', user_ban: 'ระงับบัญชี', user_unban: 'ยกเลิกระงับ',
  role_grant_admin: 'ตั้งเป็นแอดมิน', role_revoke_admin: 'ถอดสิทธิ์แอดมิน', theme_update: 'แก้หน้าตาเว็บ',
};
const TABS = [
  ['overview', 'ภาพรวม'], ['verify', 'ตรวจตัวตน'], ['pay', 'ตรวจสลิป'], ['posts', 'ประกาศ'], ['users', 'ผู้ใช้'],
  ['support', 'ข้อความช่วยเหลือ'], ['reviews', 'รีวิว'], ['settings', 'ตั้งค่าระบบ'], ['theme', 'หน้าตาเว็บ'], ['log', 'ประวัติ'],
] as const;

type SP = { tab?: string; q?: string; u?: string; f?: string; days?: string };

/** หน้าแอดมิน: ใช้ได้เฉพาะ role = admin และต้องยืนยัน 2 ชั้นแล้ว (ฐานข้อมูลบังคับซ้ำทุกคำสั่ง) */
export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { sb, user, profile, aal } = await getMe();
  if (profile?.role !== 'admin' || profile.banned_at) notFound();

  if (aal !== 'aal2') return (
    <div className="wrap form"><div className="crumb">หน้าแรก › แอดมิน</div><h1>หน้าแอดมิน</h1><MfaGate /></div>
  );

  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'overview';
  const sign = async (bucket: string, path: string | null) =>
    path ? (await sb.storage.from(bucket).createSignedUrl(path, 600)).data?.signedUrl ?? null : null;

  // ตัวเลขแจ้งเตือนบนแท็บ
  const [{ count: nV }, { count: nP }, { data: threads }] = await Promise.all([
    sb.from('verifications').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.rpc('admin_support_threads'),
  ]);
  const unread = ((threads ?? []) as { unread: number }[]).reduce((a, t) => a + Number(t.unread), 0);
  const badge: Record<string, number> = { verify: nV ?? 0, pay: nP ?? 0, support: unread };

  let body: React.ReactNode = null;

  if (tab === 'overview') {
    const days = PERIODS.find((p) => String(p) === sp.days) ?? 30;
    const { data, error } = await sb.rpc('admin_dashboard', { p_days: days });
    body = (
      <>
        <div className="periods">
          <span className="note" style={{ margin: 0 }}>ดูย้อนหลัง</span>
          {PERIODS.map((p) => <Link key={p} href={`/admin?tab=overview&days=${p}`} className={p === days ? 'on' : undefined}>{p} วัน</Link>)}
        </div>
        {error ? <div className="alert red">โหลดตัวเลขไม่สำเร็จ: {error.message}</div> : <Overview d={data as Dash} />}
      </>
    );
  }

  if (tab === 'verify') {
    const { data: vs } = await sb.from('verifications').select('*').eq('status', 'pending').order('submitted_at');
    const verifs = await Promise.all((vs ?? []).map(async (v) => ({ v, selfie: await sign('id-verification', v.selfie_path), doc: await sign('id-verification', v.doc_path) })));
    body = (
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
    );
  }

  if (tab === 'pay') {
    const { data: ps } = await sb.from('payments').select('*').eq('status', 'pending').order('created_at');
    const pays = await Promise.all((ps ?? []).map(async (p) => ({ p, slip: await sign('slips', p.slip_path) })));
    body = (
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
    );
  }

  if (tab === 'posts') {
    let q = sb.from('posts').select('id,kind,dorm_name,poster_name,zone,status,admin_hidden,admin_reason,created_at,owner_id,rooms(id)')
      .neq('status', 'closed').order('created_at', { ascending: false }).limit(100);
    if (sp.f === 'hidden') q = q.eq('admin_hidden', true);
    if (sp.q) q = q.ilike('dorm_name', `%${sp.q}%`);
    const { data: posts } = await q;
    body = (
      <div className="box"><h2>ประกาศ</h2>
        <form className="adm-act" style={{ marginBottom: 10 }}>
          <input type="hidden" name="tab" value="posts" />
          <input name="q" defaultValue={sp.q} placeholder="ค้นหาชื่อหอ" style={{ maxWidth: 260 }} />
          <select name="f" defaultValue={sp.f ?? ''} style={{ maxWidth: 200 }}><option value="">ทั้งหมด</option><option value="hidden">เฉพาะที่แอดมินซ่อน</option></select>
          <button className="btn sec">ค้นหา</button>
        </form>
        {(posts ?? []).length === 0 && <p className="note">ไม่พบประกาศ</p>}
        {(posts ?? []).map((p) => (
          <div className="adm-row" key={p.id}>
            <div>
              <Link href={`/p/${p.id}`}><b>{p.dorm_name}</b></Link> · {KINDS[p.kind as 'rent' | 'resale']} · โซน{p.zone} · {(p.rooms as unknown[]).length} ห้อง<br />
              <span className="note">ผู้ลงประกาศ {p.poster_name} · ลงเมื่อ {fmtTime(p.created_at)}</span><br />
              {p.admin_hidden ? <span className="pill red">แอดมินซ่อน · {p.admin_reason}</span>
                : p.status === 'hidden' ? <span className="pill">ระบบซ่อน (หอไม่จ่ายทันเวลา)</span> : <span className="pill ok">แสดงอยู่</span>}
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

  if (tab === 'users') {
    const { data: users, error } = await sb.rpc('admin_list_users', { p_search: sp.q ?? '', p_limit: 100 });
    body = (
      <div className="box"><h2>ผู้ใช้</h2>
        <form className="adm-act" style={{ marginBottom: 10 }}>
          <input type="hidden" name="tab" value="users" />
          <input name="q" defaultValue={sp.q} placeholder="ค้นหาอีเมล ชื่อ หรือเบอร์" style={{ maxWidth: 300 }} />
          <button className="btn sec">ค้นหา</button>
        </form>
        {error && <div className="err">{error.message}</div>}
        {((users ?? []) as { id: string; email: string; role: string; verify_status: string; verified_name: string | null; banned_at: string | null; ban_reason: string | null; created_at: string; last_sign_in_at: string | null; posts: number; mfa: boolean }[]).map((u) => (
          <div className="adm-row" key={u.id}>
            <div>
              <b>{u.email}</b> {u.role === 'admin' && <span className="pill ok">แอดมิน{u.mfa ? ' · ตั้ง 2FA แล้ว' : ' · ยังไม่ตั้ง 2FA'}</span>}
              {u.banned_at && <span className="pill red">ถูกระงับ · {u.ban_reason}</span>}<br />
              <span className="note">
                {u.verified_name ? `ชื่อตามบัตร ${u.verified_name} · ` : ''}ยืนยันตัวตน: {({ none: 'ยังไม่ยืนยัน', pending: 'รอตรวจ', approved: 'ผ่านแล้ว', rejected: 'ไม่ผ่าน' } as Record<string, string>)[u.verify_status]}
                {' · '}ประกาศ {u.posts} · สมัคร {fmtTime(u.created_at)}{u.last_sign_in_at ? ` · ล็อกอินล่าสุด ${fmtTime(u.last_sign_in_at)}` : ''}
              </span>
            </div>
            <UserActions userId={u.id} banned={!!u.banned_at} role={u.role} isSelf={u.id === user!.id} />
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'support') {
    const list = (threads ?? []) as { user_id: string; email: string; banned: boolean; last_body: string; last_at: string; last_from_admin: boolean; unread: number }[];
    const cur = list.find((t) => t.user_id === sp.u);
    const { data: msgs } = cur
      ? await sb.from('support_messages').select('id,from_admin,body,created_at').eq('user_id', cur.user_id).order('created_at')
      : { data: [] };
    body = (
      <div className="box"><h2>ข้อความช่วยเหลือ</h2>
        {list.length === 0 && <p className="note">ยังไม่มีข้อความ</p>}
        {cur ? (
          <>
            <Link href="/admin?tab=support">← กลับรายการ</Link>
            <h3 style={{ marginTop: 8 }}>{cur.email} {cur.banned && <span className="pill red">ถูกระงับ</span>}</h3>
            <SupportReply userId={cur.user_id} messages={msgs ?? []} />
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
    const { data: reviews } = await sb.from('reviews').select('id,post_id,stars,body,hidden,created_at,posts(dorm_name)').order('created_at', { ascending: false }).limit(100);
    body = (
      <div className="box"><h2>รีวิว</h2>
        {(reviews ?? []).length === 0 && <p className="note">ยังไม่มีรีวิว</p>}
        {(reviews ?? []).map((r) => (
          <div className="adm-row" key={r.id}>
            <div>
              <span className="stars">{'★'.repeat(r.stars)}</span> · <Link href={`/p/${r.post_id}`}>{(r.posts as unknown as { dorm_name: string } | null)?.dorm_name}</Link>
              {r.hidden && <span className="pill red">ซ่อนอยู่</span>}<br />
              <span>{r.body}</span><br /><span className="note">{fmtTime(r.created_at)}</span>
            </div>
            <ReviewToggle id={r.id} hidden={r.hidden} />
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'settings') {
    const { data: s } = await sb.from('app_settings').select('*').single();
    body = (
      <div className="box"><h2>ตั้งค่าระบบ</h2>
        <p className="note" style={{ marginTop: -6 }}>เปลี่ยนแล้วมีผลกับคำขอใหม่ทันที · คำขอที่กำลังดำเนินการยังใช้ราคาเดิม · ทุกการแก้ไขบันทึกในแท็บ &quot;ประวัติ&quot;</p>
        <SettingsForm s={s as Settings} />
      </div>
    );
  }

  if (tab === 'theme') {
    const { data: t } = await sb.from('site_theme').select('primary_color,hero_title,hero_sub,hero_path').maybeSingle();
    body = (
      <div className="box"><h2>หน้าตาเว็บ</h2>
        <p className="note" style={{ marginTop: -6 }}>เปลี่ยนสี รูปหน้าแรก และข้อความหน้าแรกได้เอง กดบันทึกแล้วเว็บเปลี่ยนทันที ทุกการแก้ไขเก็บไว้ในแท็บ &quot;ประวัติ&quot;</p>
        <ThemeForm t={(t as SiteTheme | null) ?? { primary_color: DEFAULT_THEME.color, hero_title: null, hero_sub: null, hero_path: null }} />
      </div>
    );
  }

  if (tab === 'log') {
    const { data: logs } = await sb.from('admin_log').select('*').order('at', { ascending: false }).limit(100);
    body = (
      <div className="box"><h2>ประวัติการทำงานของแอดมิน (100 รายการล่าสุด)</h2>
        {(logs ?? []).length === 0 && <p className="note">ยังไม่มีประวัติ</p>}
        {(logs ?? []).map((l) => (
          <div className="adm-row" key={l.id}>
            <div>
              <b>{ACTION_TH[l.action] ?? l.action}</b> · <span className="note">{fmtTime(l.at)} · เป้าหมาย {l.target}</span>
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
    <div className="wrap form" style={{ maxWidth: 1000 }}>
      <h1>หน้าแอดมิน</h1>
      <nav className="admtabs">
        {TABS.map(([k, n]) => (
          <Link key={k} href={`/admin?tab=${k}`} className={tab === k ? 'on' : undefined}>{n}{badge[k] ? <span className="n">{badge[k]}</span> : null}</Link>
        ))}
      </nav>
      {body}
    </div>
  );
}
