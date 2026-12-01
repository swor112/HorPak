import Link from 'next/link';
import Icon from './Icon';

export default function Footer() {
  return (
    <footer className="foot2"><div className="wrap">
      <div className="fbrand"><span className="mark sm"><Icon name="home" size={18} /></span><span><b>หอชัวร์</b> มหาสารคาม<br /><small>หาหอพักง่ายๆ ใกล้ มมส. และในเมืองมหาสารคาม</small></span></div>
      <nav className="flinks" aria-label="ลิงก์ท้ายเว็บ">
        <Link href="/?kind=rent">หอให้เช่า</Link>
        <Link href="/?kind=resale">ขายต่อสัญญา</Link>
        <Link href="/post/new">ลงประกาศฟรี</Link>
        <Link href="/privacy">นโยบายความเป็นส่วนตัว</Link>
        <Link href="/support">แจ้งทีมงาน</Link>
      </nav>
    </div></footer>
  );
}
