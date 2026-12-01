/* หน้ารายละเอียดห้อง + ฟอร์มขอติดต่อ / ยกเลิกคำขอ (นักศึกษา) */
import { WIN_H, MAX_REQ, AREAS, KINDS, MONTHS, CANCEL_REASONS as REASONS } from '@/lib/config';
import { SELLER_FEE, OWNER_WIN_H, resFee, stuFee } from '../demo-fees.js';
import { $, esc, baht, IC, fmtLeft, fmtTime, payModal, closeM, toast } from '../dom.js';
import { st, L, owner, active, lockOf, mine, waitingMine, visible, roomName, firstCost, avg, mapOf, addOrder, postPay, ownerPay, expireOrder } from '../store.js';
import { title, locTxt, photo, badges, statusPill, priceBox, nearby } from '../ui.js';
import { rerender, show } from '../nav.js';
export function renderDetail(){
  const l=L.find(x=>x.id===st.cur);if(!l)return show('list');
  if(!visible(l)&&!mine(l.id)){$('#detail').innerHTML=`<div class="crumb"><a href="#" id="back">หน้าแรก</a></div><div class="empty">ประกาศนี้ปิดชั่วคราว ${nearby(l)}</div>`;return}
  const r=mine(l.id),open=r&&r.st==='open',lk=lockOf(l),o=owner(l);
  const step=(n,t,s)=>`<li class="${s}"><i>${s==='done'?'✓':n}</i><span>${t}</span></li>`;
  let act='';
  if(r&&r.st==='wait'){
    act=`<div class="alert lock-a">${IC.lock} ล็อกประกาศนี้ไว้ให้คุณแล้ว คนอื่นขอติดต่อห้องนี้ไม่ได้ระหว่างรอหอยืนยัน</div>
    <ol class="steps">${step(1,'ส่งคำขอแล้ว · แจ้งเจ้าของหอทาง LINE แล้ว','done')}${step(2,`รอหอยืนยัน · เหลือ ${fmtLeft(r.dl)} (ถึง ${fmtTime(r.dl)})`,'now')}${step(3,`ชำระค่าบริการ ${baht(stuFee(l))} บาท (1.5%)`,'')}${step(4,'เห็นเบอร์และ LINE ของกันและกัน','')}</ol>
    <p class="note">ยังไม่มีค่าใช้จ่ายตอนนี้ เมื่อหอยืนยัน เราจะแจ้งคุณทาง LINE ให้ชำระค่าบริการ ถ้าหอไม่ตอบทันเวลา สิทธิ์ขอจะคืนให้อัตโนมัติ</p>
    <button class="btn sec" id="cancel" style="width:100%;margin-top:8px">ยกเลิกคำขอ</button>
    <div class="demo">จำลอง: <button id="dPaid">${l.kind==='resale'?`ผู้ปล่อยสัญญาจ่าย ${baht(resFee(l))} บาทแล้ว`:`หอจ่าย ${SELLER_FEE} บาทแล้ว`}</button><button id="dNo">ครบ ${l.kind==='resale'?WIN_H:OWNER_WIN_H} ชม. หอไม่ตอบ</button></div>`;
  }else if(r&&r.st==='stpay'){
    act=`<div class="alert ok">${IC.check} หอยืนยันแล้วว่าห้องยังว่าง ชำระค่าบริการเพื่อเห็นเบอร์และ LINE ของกันและกัน</div>
    <ol class="steps">${step(1,'ส่งคำขอแล้ว','done')}${step(2,'หอยืนยันแล้ว','done')}${step(3,`ชำระค่าบริการ ${baht(stuFee(l))} บาท · ภายใน ${fmtTime(r.sdl)}`,'now')}${step(4,'เห็นเบอร์และ LINE ของกันและกัน','')}</ol>
    <button class="btn" id="payStu" style="width:100%">ชำระ ${baht(stuFee(l))} บาท (1.5% ของ${l.kind==='resale'?'ราคาขายต่อ':'ค่าห้อง'})</button>
    <p class="note">ห้องยังล็อกไว้ให้คุณ ถ้าไม่ชำระภายในเวลา คำขอจะหมดอายุและห้องกลับมาให้คนอื่นขอได้ · คืนเงินเต็มจำนวน หากห้องไม่มีอยู่จริงหรือข้อมูลไม่ตรงกับประกาศ</p>
    <button class="btn sec" id="cancel" style="width:100%;margin-top:8px">ยกเลิกคำขอ</button>`;
  }else if(open){
    act=`<ol class="steps">${step(1,'ส่งคำขอแล้ว','done')}${step(2,'หอยืนยันแล้ว','done')}${step(3,'ชำระค่าบริการแล้ว','done')}${step(4,'ติดต่อกันได้เลย','done')}</ol>
    ${l.kind==='rent'?`<div class="perk"><div style="font-weight:600">รหัสส่วนลดจากหอชัวร์</div><code>${esc(r.code)}</code><div class="note" style="margin:4px 0 0">ยื่นรหัสนี้ตอนทำสัญญา รับ <b style="color:var(--ink)">${esc(l.perk||'ลดค่าห้องเดือนแรก 100 บาท')}</b> ใช้ได้เฉพาะคนที่ติดต่อผ่านเว็บ</div></div>`:''}`;
  }else if(lk){
    act=`<div class="alert lock-a">${IC.lock} <b>มีผู้สนใจกำลังติดต่อห้องนี้</b><br>ล็อกไว้ชั่วคราวถึง ${fmtTime(lk.dl)} ถ้าไม่ได้ข้อสรุป ห้องจะกลับมาให้ขอได้อีกครั้ง</div>
    <button class="btn" style="width:100%" disabled>ยังขอติดต่อห้องนี้ไม่ได้</button>${nearby(l)}`;
  }else{
    const used=waitingMine(),full=used>=MAX_REQ;
    act=`${r&&r.st==='expired'?`<div class="alert">${r.why==='student'?'คุณไม่ได้ชำระค่าบริการภายในเวลา คำขอหมดอายุแล้ว':`หอไม่ตอบภายใน ${l.kind==='resale'?WIN_H:OWNER_WIN_H} ชม. คืนสิทธิ์ขอให้คุณแล้ว`}</div>`:''}
    <button class="btn" id="ask" style="width:100%" ${full?'disabled':''}>${full?`ใช้สิทธิ์ขอครบ ${MAX_REQ} ห้องแล้ว`:'ขอติดต่อห้องนี้'}</button>
    <p class="note">${full?'รอให้หอตอบหรือหมดเวลาก่อน สิทธิ์จะคืนให้อัตโนมัติ':`ยังไม่มีค่าใช้จ่ายตอนกดขอ ระบบแจ้งเจ้าของหอทาง LINE ทันที เมื่อหอยืนยันแล้วจึงชำระค่าบริการ ${baht(stuFee(l))} บาท (1.5%) · ขอได้พร้อมกันสูงสุด ${MAX_REQ} ห้อง (ใช้ไป ${used}/${MAX_REQ}) · ระหว่างรอ ห้องถูกล็อกไว้ให้คุณ หอต้องตอบภายใน ${l.kind==='resale'?WIN_H:OWNER_WIN_H} ชม. (นับเวลา 08:00–20:00)`}</p>
    ${active(l)?`<p class="note" style="color:var(--ok)">${IC.check} ${l.kind==='resale'?'ผู้ปล่อยสัญญาชำระค่าบริการไว้แล้ว':'หอนี้มีรอบอยู่แล้ว'} ชำระค่าบริการได้ทันทีหลังกดขอ ไม่ต้องรอยืนยัน</p>`:''}
    ${r&&r.st==='expired'?nearby(l):''}`;
  }
  const mapUrl=mapOf(l);
  const rows=[['โทรศัพท์',esc(o.phone)],['LINE',esc(o.line)]];
  const contact=`<div class="lock ${open?'open':''}"><div style="font-weight:600;margin-bottom:4px;display:flex;gap:6px;align-items:center">${open?IC.check+' ช่องทางติดต่อหอ':IC.lock+' เบอร์โทรและ LINE (แสดงเมื่อชำระค่าบริการแล้ว)'}</div>
    ${rows.map(([k,v])=>`<div class="row"><span>${k}</span><span class="${open?'':'hid'}">${open?v:'••••••'}</span></div>`).join('')}</div>`;
  const others=L.filter(x=>x.own===l.own&&x.id!==l.id&&visible(x));
  $('#detail').innerHTML=`<div class="crumb"><a href="#" id="back">หน้าแรก</a> › มหาสารคาม › ${AREAS[l.area].n} › โซน${esc(l.zone)}</div>
  <div class="gal">${[0,1,2].map(i=>photo(l,i,false)).join('')}</div>
  <div class="det"><div>
    <div class="box">
      <h1>${esc(l.name)}</h1>
      <div style="font-size:16px;font-weight:500;margin-bottom:4px">${title(l)} · ห้อง ${esc(l.room)}</div>
      <div class="loc" style="margin-bottom:8px">${IC.pin}${locTxt(l)} · ${esc(l.dist)}</div>
      <a href="${esc(mapUrl)}" target="_blank" rel="noopener" style="display:inline-flex;gap:4px;align-items:center;font-size:14px;margin-bottom:6px">${IC.pin}ดูแผนที่ Google Maps</a>
      <div class="note" style="margin:0 0 8px">ผู้ลงประกาศ: <b style="color:var(--ink)">${esc(l.pname||o.name)}</b></div>
      <div class="badges" style="padding:0">${statusPill(l)}${badges(l)}</div>
    </div>
    <div class="box"><h2>รายละเอียดห้อง</h2>
      <table class="kv"><tr><th>ประเภทประกาศ</th><td>${KINDS[l.kind]}</td></tr><tr><th>ประเภทห้อง</th><td>${l.ac?'ห้องแอร์':'ห้องพัดลม'}</td></tr><tr><th>ชั้น</th><td>${l.floor}</td></tr>
      <tr><th>ค่าน้ำ</th><td>${l.water} บาท/หน่วย</td></tr><tr><th>ค่าไฟ</th><td>${l.elec} บาท/หน่วย</td></tr><tr><th>รูปภาพ</th><td>${l.imgs.length} รูป</td></tr>
      ${l.kind==='resale'?`<tr><th>สัญญาสิ้นสุด</th><td>${esc(l.end||'-')}</td></tr>`:`<tr><th>ของแถมเมื่อจองผ่านเว็บ</th><td>${esc(l.perk||'ลดค่าห้องเดือนแรก 100 บาท')}</td></tr>`}</table>
      ${l.kind==='resale'?`<p class="note">การขายต่อสัญญาต้องได้รับความยินยอมจากหอพัก ผู้รับช่วงควรสอบถามหอพักก่อนชำระเงิน</p>`:''}
    </div>
    <div class="box"><h2>ค่าใช้จ่าย</h2>
      <table class="kv"><tr><th>ค่าห้องต่อเดือน</th><td>${baht(l.month)} บาท</td></tr><tr><th>ค่าห้องต่อเทอม</th><td>${l.term?baht(l.term)+' บาท':'-'}</td></tr><tr><th>ค่าประกันห้อง</th><td>${baht(l.dep)} บาท</td></tr>
      ${l.kind==='resale'?`<tr><th>ราคาขายต่อสัญญา</th><td>${baht(l.ask)} บาท</td></tr>`:`<tr><th>ค่าใช้จ่ายแรกเข้าอื่น</th><td>${baht(l.extra)} บาท</td></tr>`}
      <tr class="tot"><th>ชำระวันเข้าอยู่</th><td>${baht(firstCost(l))} บาท</td></tr></table>
      <p class="note">ค่าบริการติดต่อผ่านเว็บ ${baht(stuFee(l))} บาท (1.5% ของ${l.kind==='resale'?'ราคาขายต่อ':'ค่าห้องต่อเดือน'}) ชำระหลังหอยืนยันว่าห้องยังว่างเท่านั้น</p>
    </div>
    ${others.length?`<div class="box"><h2>ห้องอื่นของผู้ลงประกาศนี้</h2><div class="sug" style="margin:0">${others.map(x=>`<button data-go="${x.id}"><span>ห้อง ${esc(x.room)} · ${x.ac?'แอร์':'พัดลม'} ชั้น ${x.floor} ${lockOf(x)?' · <span class="pill lockp">มีผู้สนใจกำลังติดต่อ</span>':''}</span><b>${baht(x.kind==='resale'?x.ask:x.month)} บ.</b></button>`).join('')}</div></div>`:''}
    <div class="box"><h2>ที่ตั้ง</h2>
      <p style="margin:0 0 10px">${locTxt(l)} · ${esc(l.dist)}</p>
      ${l.mapimg?`<img src="${l.mapimg}" alt="แผนที่" style="width:100%;border-radius:6px;border:1px solid var(--line);margin-bottom:10px">`:''}
      <a class="btn sec" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none" href="${esc(mapUrl)}" target="_blank" rel="noopener">${IC.pin} เปิดใน Google Maps</a>
    </div>
    <div class="box"><h2>รีวิว ${avg(l)?`<span class="rate"><span class="stars">★</span> <b>${avg(l)}</b> จาก ${l.reviews.length} รีวิว</span>`:''}</h2>
      <p class="note" style="margin:-6px 0 8px">รีวิวได้เฉพาะผู้ที่ติดต่อห้องนี้ผ่านเว็บไซต์แล้ว</p>
      ${l.reviews.length?l.reviews.map(r=>`<div class="rev"><span class="stars">${'★'.repeat(r.s)}</span><span style="color:var(--line)">${'★'.repeat(5-r.s)}</span> <b>${esc(r.n)}</b><div>${esc(r.t)}</div></div>`).join(''):'<p class="note">ยังไม่มีรีวิว</p>'}
      ${open?`<form id="rf" style="border-top:1px solid var(--line);padding-top:12px;margin-top:6px"><label>ให้คะแนน</label><div class="seg" id="rs">${[1,2,3,4,5].map(i=>`<button type="button" data-s="${i}" class="${i===5?'on':''}">${i} ★</button>`).join('')}</div>
      <label for="rt">ความคิดเห็น</label><textarea id="rt" rows="3"></textarea><button class="btn" style="margin-top:8px">ส่งรีวิว</button></form>`:''}
    </div>
  </div>
  <aside class="side"><div class="box">
    ${priceBox(l)}
    ${contact}
    ${open?`<div class="alert">ก่อนโอนเงินให้หอพักหรือผู้ลงประกาศ ชื่อบัญชีผู้รับต้องเป็น <b>${esc(l.pname||o.name)}</b> หากไม่ตรง ห้ามโอน และแจ้งเว็บไซต์ทันที</div>`:''}
    ${act}
  </div></aside></div>`;
}

/* ฟอร์มขอติดต่อ (นักศึกษา) */
export function askModal(l){
  const now=new Date(),mo=[0,1,2,3,4,5].map(i=>{const d=new Date(now.getFullYear(),now.getMonth()+i,1);return `${MONTHS[d.getMonth()]} ${(d.getFullYear()+543)%100}`});
  const bud=['ไม่ระบุ','ไม่เกิน 2,500','2,500–3,000','3,000–3,500','3,500 ขึ้นไป'];
  $('#mbox').innerHTML=`<h3 style="margin-bottom:4px">ขอติดต่อ ${esc(roomName(l))}</h3>
  <p class="note" style="margin:0 0 12px">ยังไม่มีค่าใช้จ่ายตอนนี้ ระบบจะแจ้งเจ้าของหอทาง LINE ทันที เมื่อหอยืนยันว่าห้องยังว่าง คุณจะได้รับแจ้งให้ชำระ ${baht(stuFee(l))} บาท (1.5%) หอจะเห็นแค่ชื่อเล่นและความต้องการของคุณ เบอร์และ LINE แสดงให้กันเมื่อชำระครบแล้ว</p>
  <label for="mNick">ชื่อ <em>*</em></label><input id="mNick" value="${esc(st.me?.nick||'')}">
  <div class="grid2" style="margin:10px 0"><div><label for="mPhone">เบอร์โทร <em>*</em></label><input id="mPhone" type="tel" inputmode="tel" value="${esc(st.me?.phone||'')}"></div><div><label for="mLine">LINE ID <em>*</em></label><input id="mLine" value="${esc(st.me?.line||'')}"></div>
  <div><label for="mMove">ย้ายเข้าเดือน</label><select id="mMove">${mo.map(m=>`<option>${m}</option>`).join('')}</select></div><div><label for="mBud">งบต่อเดือน</label><select id="mBud">${bud.map(b=>`<option>${b}</option>`).join('')}</select></div></div>
  <label class="chk"><input type="checkbox" id="mOk"> ยินยอมให้ส่งชื่อเล่นและความต้องการให้หอ และแสดงเบอร์/LINE ให้หอเมื่อชำระค่าบริการครบแล้ว</label>
  <div class="alert hide" id="mErr"></div>
  <div style="display:flex;gap:8px;margin-top:12px"><button class="btn sec" id="mx" style="flex:1">ยกเลิก</button><button class="btn" id="mSend" style="flex:2">ส่งคำขอ</button></div>`;
  $('#modal').classList.add('on');$('#mNick').focus();
  $('#mx').onclick=closeM;
  $('#mSend').onclick=()=>{const v=id=>$('#'+id).value.trim(),miss=[];
    if(!v('mNick'))miss.push('ชื่อ');if(!v('mPhone'))miss.push('เบอร์โทร');if(!v('mLine'))miss.push('LINE ID');if(!$('#mOk').checked)miss.push('การยินยอม');
    if(miss.length){$('#mErr').textContent='กรุณากรอกให้ครบ: '+miss.join(', ');$('#mErr').classList.remove('hide');return}
    if(lockOf(l)){closeM();toast('มีผู้สนใจขอห้องนี้ไปก่อนแล้ว');return rerender()}
    st.me={nick:v('mNick'),phone:v('mPhone'),line:v('mLine')||'-'};
    const o=addOrder(l,{me:true,nick:st.me.nick,phone:st.me.phone,line:st.me.line,move:v('mMove'),bud:v('mBud')});closeM();
    toast(o.st==='stpay'?`หอนี้มีรอบอยู่แล้ว ชำระ ${baht(stuFee(l))} บาท เพื่อติดต่อได้เลย`:`ส่งคำขอแล้ว แจ้งเจ้าของหอทาง LINE · หอต้องยืนยันภายใน ${l.kind==='resale'?WIN_H:OWNER_WIN_H} ชม.`);
    rerender()};
}
/* ยกเลิกคำขอ: ถามเหตุผลสั้นๆ แล้วเก็บไว้ ใช้ดูว่าหอไหนตอบช้า */
export function cancelModal(l){
  $('#mbox').innerHTML=`<h3 style="margin-bottom:4px">ยกเลิกคำขอ ${esc(roomName(l))}</h3>
  <p class="note" style="margin:0 0 12px">บอกเหตุผลสั้นๆ ช่วยให้เราปรับปรุงการตอบของหอได้</p>
  <div class="vlist" id="rsn">${REASONS.map((r,i)=>`<button type="button" data-r="${i}">${r}<b></b></button>`).join('')}</div>
  <div style="display:flex;gap:8px;margin-top:14px"><button class="btn sec" id="mx" style="flex:1">ไม่ยกเลิก</button><button class="btn" id="mCan" style="flex:2" disabled>ยืนยันยกเลิก</button></div>`;
  $('#modal').classList.add('on');let pick=null;
  $('#rsn').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;pick=REASONS[+b.dataset.r];
    document.querySelectorAll('#rsn button').forEach(x=>{x.classList.toggle('ok',x===b);x.querySelector('b').textContent=x===b?'✓':''});$('#mCan').disabled=false};
  $('#mx').onclick=closeM;
  $('#mCan').onclick=()=>{const o=mine(l.id);if(o&&(o.st==='wait'||o.st==='stpay')){o.st='cancelled';o.reason=pick;o.cat=Date.now()}
    closeM();rerender();toast('ยกเลิกคำขอแล้ว ปลดล็อกห้อง คืนสิทธิ์ขอ และแจ้งผู้ลงประกาศทาง LINE แล้ว')};
}
export function bindDetail(){
  $('#detail').onclick=e=>{
    if(e.target.id==='back'){e.preventDefault();return show('list')}
    const t=e.target.closest('button');if(!t)return;const l=L.find(x=>x.id===st.cur);
    if(t.dataset.go){st.cur=+t.dataset.go;return show('detail')}
    if(t.id==='ask')askModal(l);
    if(t.id==='cancel')cancelModal(l);
    if(t.id==='dPaid'){if(l.kind==='resale')postPay(l.id);else ownerPay(l.own);rerender();toast(`หอยืนยันแล้ว ชำระ ${baht(stuFee(l))} บาท เพื่อติดต่อ`)}
    if(t.id==='payStu')payModal(stuFee(l),`ค่าบริการติดต่อ · ${roomName(l)}`,()=>{const o=mine(st.cur);if(o&&o.st==='stpay')o.st='open';rerender();toast('ชำระแล้ว เห็นเบอร์และ LINE ของกันและกัน')});
    if(t.id==='dNo'){expireOrder(mine(st.cur));rerender();toast('หมดเวลา คืนสิทธิ์ขอให้คุณแล้ว')}
    if(t.dataset.s)document.querySelectorAll('#rs button').forEach(b=>b.classList.toggle('on',b===t));
  };
  $('#detail').onsubmit=e=>{e.preventDefault();const l=L.find(x=>x.id===st.cur);const t=$('#rt').value.trim();if(!t)return toast('กรุณาเขียนความคิดเห็น');
    l.reviews.unshift({n:'ผู้ใช้ที่ติดต่อแล้ว',s:+(document.querySelector('#rs button.on')?.dataset.s||5),t});renderDetail();toast('บันทึกรีวิวแล้ว')};
}
