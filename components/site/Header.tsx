import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import SignOutButton from './SignOutButton';

/**
 * หัวเว็บ: ประเภทประกาศ (เช่า/ขายต่อ) เลือกที่แท็บหน้าแรกแล้ว ไม่ซ้ำในเมนู
 * ล็อกอินแล้ว เมนูรองเก็บไว้ในปุ่ม "บัญชี" ให้แถวบนไม่รก
 */
export default async function Header() {
  const { user, profile } = await getMe();
  const banned = !!profile?.banned_at;
  return (
    <>
      <header className="top"><div className="wrap">
        <Link href="/" className="logo"><b>ห</b>หอชัวร์ <small>มหาสารคาม</small></Link>
        <nav className="menu">
          {user && <Link href="/saved" className="m-fav" aria-label="ที่ถูกใจ"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 4.5 6.6 4.5c2.1 0 3.7 1.1 4.6 2.6.9-1.5 2.5-2.6 4.6-2.6 3.7 0 5.7 3.9 4.2 7.3C19.5 16.4 12 21 12 21z" /></svg><span>ที่ถูกใจ</span></Link>}
          {user && <Link href="/mine">การจองของฉัน</Link>}
          {user && profile?.account_type !== 'seeker' && <Link href="/seller">ประกาศของฉัน</Link>}
          {!banned && <Link href="/post/new" className="cta">ลงประกาศ</Link>}
          {user ? (
            <details className="acct">
              <summary>บัญชี</summary>
              <div className="acct-menu">
                {profile?.role === 'admin' && <Link href="/admin">หน้าแอดมิน</Link>}
                <Link href="/account">ข้อมูลของฉัน</Link>
                <Link href="/support">ติดต่อทีมงาน</Link>
                <SignOutButton />
              </div>
            </details>
          ) : <Link href="/login">เข้าสู่ระบบ</Link>}
        </nav>
      </div></header>
      {banned && (
        <div className="ban-bar"><div className="wrap">
          <b>บัญชีนี้ถูกระงับ</b> ({profile?.ban_reason}) ยังดูประกาศได้ แต่ลงประกาศ จองห้อง และชำระเงินไม่ได้
          {' '}<Link href="/support">คุยกับทีมงาน</Link>
        </div></div>
      )}
    </>
  );
}
