import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import SignOutButton from './SignOutButton';

/** หัวเว็บจริง: เมนูเปลี่ยนตามสถานะล็อกอิน · บัญชีที่ถูกระงับเห็นแถบแจ้งเตือนทุกหน้า */
export default async function Header() {
  const { user, profile } = await getMe();
  const banned = !!profile?.banned_at;
  return (
    <>
      <header className="top"><div className="wrap">
        <Link href="/" className="logo" style={{ textDecoration: 'none', color: 'inherit' }}><b>ห</b>หอชัวร์ <small>มหาสารคาม</small></Link>
        <nav className="menu">
          <Link href="/?kind=rent">หอให้เช่า</Link>
          <Link href="/?kind=resale">ขายต่อสัญญา</Link>
          {user && <Link href="/mine">คำขอของฉัน</Link>}
          {user && <Link href="/seller">จัดการประกาศ</Link>}
          {user && <Link href="/support">ช่วยเหลือ</Link>}
          {profile?.role === 'admin' && <Link href="/admin">แอดมิน</Link>}
          {!banned && <Link href="/post/new" className="cta">ลงประกาศฟรี</Link>}
          {user ? <SignOutButton /> : <Link href="/login">เข้าสู่ระบบ</Link>}
        </nav>
      </div></header>
      {banned && (
        <div className="ban-bar"><div className="wrap">
          <b>บัญชีของคุณถูกระงับ</b> · เหตุผล: {profile?.ban_reason} · ดูประกาศได้ตามปกติ แต่ลงประกาศ ขอติดต่อ หรือชำระเงินไม่ได้
          · <Link href="/support">ติดต่อแอดมิน / ขอความช่วยเหลือ</Link>
        </div></div>
      )}
    </>
  );
}
