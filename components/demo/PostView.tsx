/* หน้าลงประกาศ: เลือกประเภท + ฟอร์ม 5 ขั้น · การทำงานอยู่ใน legacy/views/post.js */
export default function PostView() {
  return (
      <section id="v-post" className="hide"><div className="wrap form">
        <div className="crumb">หน้าแรก › ลงประกาศ</div>
        <h1>ลงประกาศ</h1>
        <p className="note" style={{marginBottom:'16px'}}>ลงประกาศฟรี เลือกก่อนว่าคุณเป็นผู้ลงประกาศประเภทไหน แต่ละประเภทกรอกข้อมูลและคิดค่าบริการต่างกัน</p>
        <div className="who" id="who">
          <button type="button" data-who="rent"><b>ฉันเป็นเจ้าของหอพัก</b><span>ปล่อยเช่าห้องว่างของหอตัวเอง ลงได้หลายห้องในบัญชีเดียว</span><em>ค่าบริการ 79 บาท/30 วัน ครอบคลุมทุกห้อง · เลือกจ่ายเลยหรือจ่ายทีหลังได้</em></button>
          <button type="button" data-who="resale"><b>ฉันจะปล่อยต่อสัญญา</b><span>ผู้เช่าที่ต้องย้ายออกก่อนครบสัญญา หาคนมารับช่วงสัญญาและเงินประกันต่อ</span><em>ค่าบริการ 2% ของเงินประกัน จ่ายเมื่อมีผู้สนใจขอติดต่อ</em></button>
        </div>
        <form id="pf" noValidate className="hide">
          <div className="whobar"><span id="whoTxt"></span><button type="button" className="btn sec" id="whoChange">เปลี่ยนประเภท</button></div>
          <div className="sec"><h3><span>1</span>ยืนยันตัวตน</h3><div className="in">
            <div id="vstatus"></div>
            <div id="vbox">
            <label htmlFor="pfull">ชื่อ-นามสกุล ตามบัตรประชาชน <em>*</em></label><input id="pfull" placeholder="ต้องตรงกับบัตรและชื่อบัญชีที่ใช้โอน" style={{marginBottom:'12px'}} />
            <div className="grid2"><div><label htmlFor="vphone">เบอร์โทรศัพท์ <em>*</em></label><input id="vphone" type="tel" inputMode="tel" /></div><div><label htmlFor="vline">LINE ID <em>*</em></label><input id="vline" /></div></div>
            <div className="vlist" id="vf"></div>
            <input type="file" id="fSelfie" accept="image/*" className="hide" /><input type="file" id="fDoc" accept="image/*,application/pdf" className="hide" />
            <div className="thumbs" id="vthumbs"></div>
            <div className="howto"><b>วิธีถ่ายรูปคู่บัตรประชาชน</b><ol><li>ถือบัตรไว้ข้างหน้า ให้เห็นหน้าคุณและหน้าบัตรชัดในรูปเดียว</li><li>ถือกระดาษเขียนรหัส <b className="vcode"></b> ไว้ในรูปด้วย</li><li>ปิดช่องศาสนาบนบัตรได้</li></ol></div>
            <p className="note">ทีมงานตรวจด้วยตนเองภายใน 24 ชม. ต้องผ่านการตรวจก่อนจึงจะกรอกประกาศต่อได้ · ยืนยันครั้งเดียวต่อบัญชี · รูปบัตรถูกลบหลังตรวจเสร็จ เก็บไว้เฉพาะผลการตรวจ</p>
            <label className="chk"><input type="checkbox" id="pidok" /> ยินยอมให้ INROOM ใช้รูปถ่ายคู่บัตรประชาชนเพื่อยืนยันตัวตนเท่านั้น</label>
            <div className="alert hide" id="verr"></div>
            <button type="button" className="btn" id="vsend" style={{width:'100%',marginTop:'10px'}}>ส่งข้อมูลให้ทีมงานตรวจ</button>
            </div>
          </div></div>
          <div id="afterV">
          <div className="sec"><h3><span>2</span>ที่ตั้ง</h3><div className="in">
            <div className="grid2">
              <div><label htmlFor="parea">เขต <em>*</em></label><select id="parea"></select></div>
              <div><label htmlFor="pzone">โซน <em>*</em></label><select id="pzone"></select></div>
              <div><label htmlFor="pname" id="lname">ชื่อหอพัก <em>*</em></label><input id="pname" placeholder="ชื่อหอตามป้าย" /></div>
              <div><label htmlFor="proom">เลขห้อง <em>*</em></label><input id="proom" placeholder="เช่น 01" /></div>
              <div><label htmlFor="pmap">ลิงก์หมุด Google Maps</label><input id="pmap" type="url" placeholder="https://maps.app.goo.gl/..." /></div>
              <div><label htmlFor="pmapimg">หรือแนบรูปแคปแผนที่</label><input id="pmapimg" type="file" accept="image/*" /></div>
            </div>
            <label htmlFor="pdist">ระยะทางโดยประมาณ</label><input id="pdist" placeholder="เช่น ห่าง มมส ประมาณ 1 กม." />
            <p className="note">ชื่อหอ ชื่อผู้ลงประกาศ และแผนที่ แสดงในประกาศได้เลย ส่วนเบอร์โทรและ LINE แสดงเมื่อทั้งคุณและผู้สนใจชำระค่าบริการแล้ว</p>
          </div></div>
          <div className="sec"><h3><span>3</span><span className="t" id="lsec3">รายละเอียดห้อง</span></h3><div className="in">
            <label>ชั้น <em>*</em></label><div className="seg" id="pfloor"></div>
            <label>ประเภทห้อง <em>*</em></label><div className="seg" id="pac"></div>
            <div className="grid2">
              <div><label htmlFor="pmonth" id="lmonth">ค่าห้องต่อเดือน (บาท) <em>*</em></label><input id="pmonth" type="number" inputMode="numeric" /></div>
              <div className="r-only"><label htmlFor="pterm">ค่าห้องต่อเทอม (บาท)</label><input id="pterm" type="number" inputMode="numeric" placeholder="ถ้ามี" /></div>
              <div><label htmlFor="pdep" id="ldep">ค่าประกันห้อง (บาท) <em>*</em></label><input id="pdep" type="number" inputMode="numeric" /></div>
              <div className="r-only"><label htmlFor="pextra">ค่าใช้จ่ายแรกเข้าอื่น (บาท)</label><input id="pextra" type="number" inputMode="numeric" placeholder="เช่น ค่าเช่าล่วงหน้า" /></div>
              <div><label htmlFor="pwater">ค่าน้ำต่อหน่วย (บาท) <em>*</em></label><input id="pwater" type="number" inputMode="decimal" /></div>
              <div><label htmlFor="pelec">ค่าไฟต่อหน่วย (บาท) <em>*</em></label><input id="pelec" type="number" inputMode="decimal" /></div>
            </div>
            <div className="s-only">
              <div className="grid2">
                <div><label htmlFor="pask">มูลค่าสัญญา / ราคาขายต่อ (บาท) <em>*</em></label><input id="pask" type="number" inputMode="numeric" placeholder="เช่น 3000" /></div>
                <div><label htmlFor="pend">สัญญาสิ้นสุด <em>*</em></label><input id="pend" type="month" /></div>
              </div>
              <div className="fee" id="feeBox"></div>
              <label className="chk" style={{marginTop:'10px'}}><input type="checkbox" id="pconsent" /> หอพักยินยอมให้โอนสัญญาให้ผู้เช่าคนใหม่แล้ว</label>
            </div>
          </div></div>
          <div className="sec"><h3><span>4</span>รูปภาพและการติดต่อ</h3><div className="in">
            <label htmlFor="pphotos">รูปห้องจริง (สูงสุด 8 รูป) <em>*</em></label>
            <input id="pphotos" type="file" accept="image/*" multiple />
            <p className="note">รูปแรกต้องถ่ายภายในห้องคู่กับกระดาษเขียนรหัส <b id="pcode"></b> เพื่อยืนยันว่าเป็นห้องจริง</p>
            <div className="thumbs" id="thumbs"></div>
            <div className="grid2" style={{marginTop:'14px'}}>
              <div className="r-only"><label htmlFor="pperk">ของแถมสำหรับคนที่จองผ่านเว็บ</label><input id="pperk" placeholder="เช่น ซักผ้าฟรี 2 ครั้ง" /></div>
            </div>
            <div className="vlist" id="vdoc" style={{margin:'4px 0 12px'}}></div>
            <label className="chk"><input type="checkbox" id="preal" /> ข้าพเจ้ายืนยันว่ารูปและข้อมูลเป็นของห้องนี้จริง หากพบข้อมูลเท็จ บัญชีจะถูกระงับถาวร</label>
          </div></div>
          <div className="sec r-only"><h3><span>5</span>ค่าบริการ 79 บาท / 30 วัน</h3><div className="in">
            <div className="paych" id="paych">
              <button type="button" data-pay="later" className="on"><b>จ่ายทีหลัง</b><span>ลงประกาศฟรี จ่าย 79 บาทเมื่อมีคนขอติดต่อ ต้องยืนยันภายใน 2 ชม. ถ้าไม่ยืนยัน ประกาศทุกห้องจะถูกปิดชั่วคราว ระหว่างนั้นห้องถูกล็อกไว้ให้ผู้สนใจ</span></button>
              <button type="button" data-pay="now"><b>จ่ายเลย</b><span>เปิดรอบ 30 วันทันที ผู้สนใจไม่ต้องรอคุณยืนยัน ติดต่อคุณได้เลย ปล่อยห้องได้เร็วกว่า</span></button>
            </div>
            <p className="note">1 บิลครอบคลุมทุกห้องในบัญชี · ครบ 30 วันแล้วไม่ตัดเงินเอง</p>
          </div></div>
          <div className="alert hide" id="perr"></div>
          <button className="btn" type="submit" id="psubmit" style={{width:'100%'}}>ลงประกาศ</button>
          </div>
        </form>
      </div></section>
  );
}
