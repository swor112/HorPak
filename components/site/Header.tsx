import { Suspense } from 'react';
import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import SignOutButton from './SignOutButton';
import NavLinks, { NavFallback } from './NavLinks';
import Icon from './Icon';
import ThemeToggle from './ThemeToggle';
import NotifBell from './NotifBell';

/**
 * หัวเว็บแบบแถบลอย (กระจกโปร่ง): โลโก้ · เมนูหลักกลาง · เมนูผู้ใช้ขวา
 * จอเล็ก: เมนูหลักซ่อน (ใช้แท็บในกล่องค้นหาแทน) เมนูผู้ใช้เหลือแต่ไอคอน
 */
export default async function Header() {
  const { sb, user, profile } = await getMe();
  const { data: unread } = user ? await sb.rpc('notif_unread') : { data: 0 };
  const banned = !!profile?.banned_at;
  // แสดง "ประกาศของฉัน" ให้บัญชีผู้ลงประกาศ และบัญชีหาห้องที่มีประกาศของตัวเองแล้ว
  const { count: myPosts } = user && profile?.account_type === 'seeker'
    ? await sb.from('posts').select('id', { count: 'exact', head: true }).eq('owner_id', user.id).neq('status', 'closed')
    : { count: 0 };
  const seller = !!user && (profile?.account_type !== 'seeker' || (myPosts ?? 0) > 0);
  return (
    <>
      <header className="nav2"><div className="wrap"><div className="bar2">
        <Link href="/" className="brand" aria-label="หอชัวร์ มหาสารคาม หน้าแรก">
          <span className="mark"><Icon name="home" size={26} /></span>
          <span className="name"><b>หอชัวร์</b><small>มหาสารคาม</small></span>
        </Link>
        <Suspense fallback={<NavFallback />}><NavLinks /></Suspense>
        <nav className="nav-user" aria-label="บัญชีของฉัน">
          <ThemeToggle />
          {user && <NotifBell unread={Number(unread) || 0} seenAt={(profile as { notif_seen_at?: string } | null)?.notif_seen_at ?? null} />}
          {user && <Link href="/saved" className="iconlink fav-l" title="ที่ถูกใจ"><Icon name="heart" /><span>ที่ถูกใจ</span></Link>}
          {user && <Link href="/mine" className="iconlink" title="การจองของฉัน"><Icon name="calendar" /><span>การจองของฉัน</span></Link>}
          {seller && <Link href="/seller" className="iconlink" title="ประกาศของฉัน"><Icon name="list" /><span>ประกาศของฉัน</span></Link>}
          {!banned && <Link href="/post/new" className="cta2"><Icon name="plus" size={16} /><span>ลงประกาศ</span></Link>}
          {user ? (
            <details className="acct">
              <summary aria-label="เมนูบัญชี"><span className="ava"><Icon name="user" size={17} /></span><span className="acct-t">บัญชี</span></summary>
              <div className="acct-menu">
                <div className="am-head">
                  <span className="ava"><Icon name="user" size={18} /></span>
                  <span className="am-who"><b>{profile?.nickname || profile?.verified_name || 'บัญชีของฉัน'}</b><small>{user.email}</small></span>
                </div>
                {profile?.role === 'admin' && <Link href="/admin" className="am-i"><Icon name="shield" /><span>หน้าแอดมิน</span></Link>}
                <Link href="/account" className="am-i"><Icon name="user" /><span>ข้อมูลของฉัน</span></Link>
                <Link href="/support" className="am-i"><Icon name="chat" /><span>ติดต่อทีมงาน</span></Link>
                <SignOutButton className="am-i am-out" />
              </div>
            </details>
          ) : <Link href="/login" className="iconlink login-l"><Icon name="login" /><span>เข้าสู่ระบบ</span></Link>}
        </nav>
      </div></div></header>
      {banned && (
        <div className="ban-bar"><div className="wrap">
          <b>บัญชีนี้ถูกระงับ</b> ({profile?.ban_reason}) ยังดูประกาศได้ แต่ลงประกาศ จองห้อง และชำระเงินไม่ได้
          {' '}<Link href="/support">คุยกับทีมงาน</Link>
        </div></div>
      )}
    </>
  );
}
