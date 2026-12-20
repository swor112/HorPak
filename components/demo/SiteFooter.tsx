/* ท้ายเว็บ + กล่อง modal และ toast ที่ทุกหน้าใช้ร่วมกัน */
export default function SiteFooter() {
  return (
    <>
      <footer><div className="wrap"><span>© หอชัวร์ มหาสารคาม · ต้นแบบสำหรับทดสอบ ข้อมูลหอเป็นตัวอย่าง รูปภาพสร้างด้วย AI เพื่อใช้ประกอบเท่านั้น</span><span>เงื่อนไขการใช้งาน · นโยบายความเป็นส่วนตัว · ติดต่อเรา · <a href="#" id="adminLink">หน้าแอดมิน</a></span></div></footer>
      <div className="modal" id="modal" role="dialog" aria-modal="true"><div className="mbox" id="mbox"></div></div>
      <div className="toast" id="toast"></div>
      
    </>
  );
}
