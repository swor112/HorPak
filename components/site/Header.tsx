import { Suspense } from 'react';
import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import SignOutButton from './SignOutButton';
import NavLinks from './NavLinks';
import ServicesMenu from './ServicesMenu';
import Icon from './Icon';
import ThemeToggle from './ThemeToggle';
import NotifBell from './NotifBell';
import LangToggle from './LangToggle';
import { getT } from '@/lib/i18n-server';
import TermsGate from './TermsGate';
import BookingBar, { type HoldItem } from './BookingBar';
import { getServiceCategoriesSafe } from '@/lib/public-cache';

/**
 * หัวเว็บแบบแถบลอย (กระจกโปร่ง): โลโก้ · เมนูหลักกลาง · เมนูผู้ใช้ขวา
 * จอเล็ก: เมนูหลักซ่อน (ใช้แท็บในกล่องค้นหาแทน) เมนูผู้ใช้เหลือแต่ไอคอน
 */
export default async function Header() {
  const [{ sb, user, profile }, { t }, cats] = await Promise.all([getMe(), getT(), getServiceCategoriesSafe()]);
  const { data: unread } = user ? await sb.rpc('notif_unread') : { data: 0 };
  const banned = !!profile?.banned_at;
  // แสดง "ประกาศของฉัน" ให้บัญชีผู้ลงประกาศ และบัญชีหาห้องที่มีประกาศของตัวเองแล้ว
  const { count: myPosts } = user && profile?.account_type === 'seeker'
    ? await sb.from('posts').select('id', { count: 'exact', head: true }).eq('owner_id', user.id).neq('status', 'closed')
    : { count: 0 };
  const seller = !!user && (profile?.account_type !== 'seeker' || (myPosts ?? 0) > 0);
  // การจองที่ล็อกห้องไว้รอชำระ → แถบนับถอยหลังใต้หัวเว็บทุกหน้า
  let holds: HoldItem[] = [];
  if (user) {
    const { data: rq } = await sb.from('requests').select('id,room_id,student_deadline,rooms(room_no,post_id,posts(dorm_name,kind))')
      .eq('student_id', user.id).eq('status', 'stpay').not('student_deadline', 'is', null);
    const list = (rq ?? []) as unknown as { id: number; room_id: number; student_deadline: string; rooms: { room_no: string; post_id: number; posts: { dorm_name: string; kind: string } } | null }[];
    if (list.length) {
      const { data: pend } = await sb.from('payments').select('request_id').eq('payer_id', user.id).eq('status', 'pending').in('request_id', list.map((r) => r.id));
      const pending = new Set((pend ?? []).map((x) => x.request_id as number));
      holds = list.filter((r) => r.rooms).map((r) => ({
        id: r.id, deadline: r.student_deadline, pending: pending.has(r.id),
        href: `/p/${r.rooms!.post_id}?room=${r.room_id}`,
        label: `${r.rooms!.posts.dorm_name} ${r.rooms!.posts.kind === 'resale' ? t('(ขายต่อสัญญา)', '(lease resale)') : r.rooms!.posts.kind === 'house' ? t(`หลัง ${r.rooms!.room_no}`, `house ${r.rooms!.room_no}`) : t(`ห้อง ${r.rooms!.room_no}`, `room ${r.rooms!.room_no}`)}`,
      }));
    }
  }
  return (
    <>
      <header className="nav2"><div className="wrap"><div className="bar2">
        <Link href="/" className="brand" aria-label={t('INROOM มหาสารคาม หน้าแรก', 'INROOM Maha Sarakham home')}>
          <img src="/logo.png" alt="" className="mark" width={42} height={42} />
          <span className="name"><b>{t('INROOM', 'INROOM')}</b><small>{t('มหาสารคาม', 'Maha Sarakham')}</small></span>
        </Link>
        <NavLinks />
        <nav className="nav-user" aria-label={t('บัญชีของฉัน', 'My account')}>
          <ServicesMenu cats={cats} />
          <LangToggle />
          <ThemeToggle />
          {user && <NotifBell unread={Number(unread) || 0} seenAt={(profile as { notif_seen_at?: string } | null)?.notif_seen_at ?? null} />}
          {user && <Link href="/saved" className="iconlink fav-l" title={t('ที่ถูกใจ', 'Saved')}><Icon name="heart" /><span>{t('ที่ถูกใจ', 'Saved')}</span></Link>}
          {user && <Link href="/mine" className="iconlink" title={t('การจองของฉัน', 'My bookings')}><Icon name="calendar" /><span>{t('การจองของฉัน', 'My bookings')}</span></Link>}
          {seller && <Link href="/seller" className="iconlink" title={t('ประกาศของฉัน', 'My listings')}><Icon name="list" /><span>{t('ประกาศของฉัน', 'My listings')}</span></Link>}
          {!banned && <Link href="/post/new" className="cta2" aria-label={t('ลงประกาศ', 'Post')}><Icon name="plus" size={16} /><span>{t('ลงประกาศ', 'Post')}</span></Link>}
          {user ? (
            <details className="acct">
              <summary aria-label={t('เมนูบัญชี', 'Account menu')}><span className="ava"><Icon name="user" size={17} /></span><span className="acct-t">{t('บัญชี', 'Account')}</span></summary>
              <div className="acct-menu">
                <div className="am-head">
                  <span className="ava"><Icon name="user" size={18} /></span>
                  <span className="am-who"><b>{profile?.nickname || profile?.verified_name || t('บัญชีของฉัน', 'My account')}</b><small>{user.email}</small></span>
                </div>
                {profile?.role === 'admin' && <Link href="/admin" className="am-i"><Icon name="shield" /><span>{t('หน้าแอดมิน', 'Admin')}</span></Link>}
                <Link href="/account" className="am-i"><Icon name="user" /><span>{t('ข้อมูลของฉัน', 'My profile')}</span></Link>
                <Link href="/mine" className="am-i"><Icon name="calendar" /><span>{t('การจองของฉัน / ขอคืนเงิน', 'My bookings / refunds')}</span></Link>
                <Link href="/support" className="am-i"><Icon name="chat" /><span>{t('ติดต่อทีมงาน', 'Contact us')}</span></Link>
                <SignOutButton className="am-i am-out" />
              </div>
            </details>
          ) : <Link href="/login" className="iconlink login-l" aria-label={t('เข้าสู่ระบบ', 'Log in')}><Icon name="login" /><span>{t('เข้าสู่ระบบ', 'Log in')}</span></Link>}
        </nav>
      </div></div></header>
      {/* บัญชีที่ยังไม่ยอมรับเงื่อนไข/ระบุวันเกิด · === null: ถ้าโหลดโปรไฟล์ไม่ได้ ไม่ขึ้นผิด */}
      {user && !banned && profile?.terms_accepted_at === null && <Suspense fallback={null}><TermsGate /></Suspense>}
      {!banned && <BookingBar items={holds} />}
      {banned && (
        <div className="ban-bar"><div className="wrap">
          <b>{t('บัญชีนี้ถูกระงับ', 'This account is suspended')}</b> ({profile?.ban_reason}) {t('ยังดูประกาศได้ แต่ลงประกาศ จองห้อง และชำระเงินไม่ได้', 'You can still browse, but cannot post, book or pay.')}
          {' '}<Link href="/support">{t('คุยกับทีมงาน', 'Talk to our team')}</Link>
        </div></div>
      )}
    </>
  );
}
