import Link from 'next/link';

export default function Footer() {
  return (
    <footer><div className="wrap">
      <span>หอชัวร์ มหาสารคาม · <Link href="/privacy">นโยบายความเป็นส่วนตัว</Link></span>
      <span>มีปัญหาหรือเจอประกาศแปลกๆ <Link href="/support">แจ้งทีมงาน</Link></span>
    </div></footer>
  );
}
