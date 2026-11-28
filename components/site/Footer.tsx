import Link from 'next/link';

export default function Footer() {
  return (
    <footer><div className="wrap">
      <span>© หอชัวร์ มหาสารคาม</span>
      <span>เงื่อนไขการใช้งาน · นโยบายความเป็นส่วนตัว · ติดต่อเรา · <Link href="/demo">ดูต้นแบบ</Link></span>
    </div></footer>
  );
}
