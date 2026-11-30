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
          {user && <Link href="/mine">คำขอของฉัน</Link>}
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
          <b>บัญชีนี้ถูกระงับ</b> ({profile?.ban_reason}) ยังดูประกาศได้ แต่ลงประกาศ ขอติดต่อ และชำระเงินไม่ได้
          {' '}<Link href="/support">คุยกับทีมงาน</Link>
        </div></div>
      )}
    </>
  );
}
