/* หน้าแรก: hero, ช่องค้นหา, รายการประกาศ และขั้นตอนการติดต่อ · เนื้อหารายการเติมโดย legacy/views/list.js */
export default function ListView() {
  return (
      <section id="v-list">
        <div className="hero">
          <div className="bg" aria-hidden="true"></div>
          <div className="wrap">
            <h1>หาหอพักในมหาสารคาม ง่าย ชัด ปลอดภัย</h1>
            <p className="sub">ห้องว่างจากเจ้าของหอ และสัญญาขายต่อจากรุ่นพี่ ผู้ลงประกาศทุกรายยืนยันตัวตนแล้ว เห็นค่าน้ำ ค่าไฟ ค่าประกัน ก่อนติดต่อ</p>
            <div className="kpis"><div><b id="kAll">0</b>ประกาศทั้งหมด</div><div><b>7</b>โซนรอบมหาลัยและในเมือง</div><div><b>100%</b>ยืนยันตัวตนผู้ลงประกาศ</div></div>
            <div style={{height:'clamp(120px,16vw,170px)'}}></div>
          </div>
        </div>
        <div className="wrap">
            <div className="search">
          <div className="tabs" id="tabs"></div>
          <div className="sform">
            <div><label htmlFor="sArea">เขต</label><select id="sArea"></select></div>
            <div><label htmlFor="sZone">โซน</label><select id="sZone"></select></div>
            <div><label htmlFor="sAc">ประเภทห้อง</label><select id="sAc"><option value="all">ทั้งหมด</option><option value="air">ห้องแอร์</option><option value="fan">ห้องพัดลม</option></select></div>
            <div><label htmlFor="sMax">งบต่อเดือน</label><select id="sMax"><option value="">ไม่จำกัด</option><option>2000</option><option>2500</option><option>3000</option><option>3500</option><option>4000</option></select></div>
            <button className="btn" id="go">ค้นหา</button>
          </div>
          <div className="quick" id="quick"></div>
            </div>
        </div>
        <div className="wrap">
          <div className="crumb" id="crumb"></div>
          <div className="bar"><div id="count"></div>
            <label style={{display:'flex',gap:'8px',alignItems:'center',margin:'0'}}>เรียงตาม <select id="sSort"><option value="new">ล่าสุด</option><option value="lo">ราคาต่ำ → สูง</option><option value="hi">ราคาสูง → ต่ำ</option><option value="rev">รีวิวมากสุด</option></select></label>
          </div>
          <div className="list" id="list"></div>
        </div>
        <div className="how"><div className="wrap">
          <h2>ติดต่อหอผ่านหอชัวร์ทำงานอย่างไร</h2>
          <div className="g">
            <div className="s"><i>1</i><b>เลือกห้องที่ใช่</b><p>ดูราคา ค่าน้ำ ค่าไฟ ค่าประกัน และรีวิว ได้ครบก่อนติดต่อ</p></div>
            <div className="s"><i>2</i><b>กดขอติดต่อ</b><p>ระบบแจ้งเจ้าของหอทาง LINE ทันที ขอได้พร้อมกันสูงสุด 2 ห้อง ยังไม่มีค่าใช้จ่าย</p></div>
            <div className="s"><i>3</i><b>หอยืนยันภายใน 3 ชม.</b><p>ระหว่างรอ ห้องถูกล็อกไว้ให้คุณ คนอื่นขอซ้ำไม่ได้ ถ้าหอไม่ตอบ สิทธิ์ขอคืนให้คุณอัตโนมัติ</p></div>
            <div className="s"><i>4</i><b>ชำระ 1.5% แล้วคุยกันได้เลย</b><p>หอยืนยันแล้วจึงชำระค่าบริการ 1.5% ของค่าห้อง เห็นเบอร์และ LINE ของกันและกัน พร้อมรหัสส่วนลด</p></div>
          </div>
        </div></div>
      </section>
  );
}
