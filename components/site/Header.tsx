import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import SignOutButton from './SignOutButton';

/** หัวเว็บจริง: เมนูเปลี่ยนตามสถานะล็อกอิน */
export default async function Header() {
  const { user, profile } = await getMe();
  return (
    <header className="top"><div className="wrap">
      <Link href="/" className="logo" style={{ textDecoration: 'none', color: 'inherit' }}><b>ห</b>หอชัวร์ <small>มหาสารคาม</small></Link>
      <nav className="menu">
        <Link href="/?kind=rent">หอให้เช่า</Link>
        <Link href="/?kind=resale">ขายต่อสัญญา</Link>
        {user && <Link href="/mine">คำขอของฉัน</Link>}
        {user && <Link href="/seller">จัดการประกาศ</Link>}
        {profile?.role === 'admin' && <Link href="/admin">แอดมิน</Link>}
        <Link href="/post/new" className="cta">ลงประกาศฟรี</Link>
        {user ? <SignOutButton /> : <Link href="/login">เข้าสู่ระบบ</Link>}
      </nav>
    </div></header>
  );
}
