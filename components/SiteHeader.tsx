/* แถบหัวเว็บ: โลโก้และเมนูหลัก · ปุ่มเมนูทำงานผ่าน legacy/nav.js (data-v / data-k) */
export default function SiteHeader() {
  return (
      <header className="top"><div className="wrap">
        <div className="logo" id="home"><b>ห</b>หอชัวร์ <small>มหาสารคาม</small></div>
        <nav className="menu">
          <button data-v="list" data-k="rent">หอให้เช่า</button>
          <button data-v="list" data-k="resale">ขายต่อสัญญา</button>
          <button data-v="mine" id="mineBtn">คำขอของฉัน</button>
          <button data-v="seller" id="sellerBtn">จัดการประกาศ</button>
          <button data-v="post" className="cta">ลงประกาศฟรี</button>
        </nav>
      </div></header>
  );
}
