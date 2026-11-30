/* หน้าจัดการประกาศ: แท็บเจ้าของหอพัก / ปล่อยต่อสัญญา */
import { WIN_H, DAY } from '@/lib/config';
import { SELLER_FEE, OWNER_WIN_H, resFee } from '../demo-fees.js';
import { SELF, SELF_R } from '@/lib/mock-data';
import { $, esc, baht, IC, fmtLeft, fmtTime, fmtDate, payModal, toast } from '../dom.js';
import { OWN, L, ORD, owner, billOn, lockOf, mine, visible, roomName, addOrder, postPay, ownerPay, expireOrder, P, S, confirmOwnerPosts } from '../store.js';
import { rerender, show } from '../nav.js';
/* สำหรับเจ้าของหอ (บัญชีตัวอย่าง: สมพร ใจดี · บ้านสวนแสงจันทร์) */
export function ownerTab(){
  const me=OWN[SELF],on=billOn(me),posts=L.filter(l=>l.own===SELF&&!l.closed);
  const ords=ORD.filter(o=>posts.some(p=>p.id===o.lid)).sort((a,b)=>b.at-a.at),w=ords.filter(o=>o.st==='wait'),latest=w[0];
  const hid=posts.filter(p=>p.hidden);
  const billBox=on?`<div class="alert ok">${IC.check} รอบ 30 วันใช้งานอยู่ถึง <b>${fmtDate(me.bill)}</b> · ครอบคลุมทุกห้องในบัญชีนี้ คนที่ขอติดต่อเข้ามาในรอบนี้ ชำระค่าบริการแล้วติดต่อคุณได้ทันที คุณไม่ต้องจ่ายเพิ่ม</div>`
    :me.ended?`<div class="alert red"><b>⚠ ยังไม่ได้ชำระบิลรอบใหม่</b><br>ประกาศของคุณยังแสดงตามปกติ แต่ผู้สนใจต้องรอคุณยืนยันก่อนถึงจะติดต่อได้ ชำระ ${SELLER_FEE} บาทตอนนี้ ผู้สนใจจะติดต่อคุณได้ทันทีตลอด 30 วัน ไม่ต้องรอคุณตอบ ช่วยให้ปล่อยห้องได้เร็วขึ้น<br><button class="btn" id="payNow" style="margin-top:10px">ชำระ ${SELLER_FEE} บาท เปิดรอบ 30 วัน</button></div>`
    :`<div class="alert">ยังไม่มีรอบ · ลงประกาศฟรี ไม่มีค่าใช้จ่ายจนกว่าจะมีคนขอติดต่อ<br><button class="btn sec" id="payNow" style="margin-top:10px">เปิดรอบล่วงหน้า ${SELLER_FEE} บาท (ผู้สนใจไม่ต้องรอคุณยืนยัน)</button></div>`;
  const pstat=p=>{const lk=lockOf(p);
    if(p.rejected)return `<span class="pill red">ไม่ผ่านการตรวจตัวตน · ${esc(p.rejectReason)} · กรุณาลงประกาศใหม่</span>`;
    if(p.pending)return `<span class="pill">${IC.clock} รอทีมงานตรวจตัวตน (ภายใน 24 ชม.)</span>`;
    if(p.hidden)return `<span class="pill red">${IC.eye} ซ่อนชั่วคราว · ไม่ได้ยืนยันคำขอทันเวลา</span>`;
    if(lk)return `<span class="pill lockp">${IC.lock} ล็อกไว้ให้ผู้สนใจ · ${lk.st==='stpay'?'รอนักศึกษาชำระ':'รอคุณยืนยัน เหลือ '+fmtLeft(lk.dl)}</span>`;
    return `<span class="pill ok">แสดงอยู่</span>`};
  const card=o=>{const p=L.find(x=>x.id===o.lid);
    return `<div class="ord"><div><b>คุณ${esc(o.nick)}</b> สนใจห้อง${esc(o.ac)} · ย้ายเข้า ${esc(o.move)} · งบ ${esc(o.bud)}<br><span class="note">ห้อง ${esc(p.room)} · ขอเมื่อ ${fmtTime(o.at)}</span><br>
    ${o.st==='wait'?`<span class="pill">${IC.clock} เหลือ ${fmtLeft(o.dl)} (ถึง ${fmtTime(o.dl)})</span><br><span class="note">${IC.lock} เบอร์และ LINE ของน้องจะแสดงเมื่อชำระครบทั้งสองฝ่าย</span>`:o.st==='stpay'?`<span class="pill ok">คุณชำระแล้ว · รอน้องชำระค่าบริการ</span><br><span class="note">${IC.lock} เบอร์และ LINE จะแสดงเมื่อน้องชำระ (ภายใน ${fmtTime(o.sdl)})</span>`:o.st==='open'?`<span class="pill ok">ติดต่อได้</span> <span class="note">โทร ${esc(o.phone)} · LINE ${esc(o.line)}</span>`:o.st==='cancelled'?`<span class="pill">น้องยกเลิกคำขอ · เหตุผล: ${esc(o.reason)}</span>`:`<span class="pill">${o.why==='student'?'น้องไม่ได้ชำระในเวลา · ห้องกลับมาแสดงตามปกติ':'หมดเวลา · คืนสิทธิ์ให้นักศึกษาแล้ว'}</span>`}</div>
    ${o.st==='wait'?`<button class="btn" data-pay="1">จ่าย ${SELLER_FEE} บาท ยืนยันห้องว่าง</button>`:o.st==='stpay'?`<div class="demo" style="border:0;margin:0;padding:0">จำลอง: <button data-stu="${o.id}">น้องชำระแล้ว</button></div>`:''}</div>`};
  return `<h1>${esc(me.dorm)}</h1><p class="note" style="margin-bottom:16px">บัญชี ${esc(me.name)} · ${posts.length} ประกาศ · ข้อมูลตัวอย่างสำหรับทดสอบ</p>
  ${hid.length?`<div class="alert red"><b>ประกาศทั้งหมด ${hid.length} ห้องถูกปิดชั่วคราว</b> เพราะไม่ได้ชำระ ${SELLER_FEE} บาทภายใน ${OWNER_WIN_H} ชม. หลังมีผู้สนใจ · ยืนยันว่าห้องยังว่างเพื่อเปิดประกาศทั้งหมดอีกครั้ง และชำระ ${SELLER_FEE} บาทเพื่อให้ผู้สนใจติดต่อคุณได้ทันที<br><button class="btn" data-confirm="${hid[0].id}" style="margin-top:8px">ยืนยันประกาศทั้งหมด (ห้องยังว่าง)</button></div>`:''}
  <div class="stats"><div><b>${S.views}</b><span>คนดูประกาศเดือนนี้</span></div><div><b>${ords.length}</b><span>คนขอติดต่อเดือนนี้</span></div><div><b>${w.length}</b><span>คำขอรอคุณตอบ</span></div></div>
  <div class="box"><h2>บิลรอบ 30 วัน</h2>${billBox}
    <table class="ex"><tr><th>กรณี</th><th>จ่าย</th></tr>
    <tr><td>ไม่มีคนขอติดต่อเลย 30 วัน</td><td>0 บาท</td></tr>
    <tr><td>คนแรกขอวันที่ 2 คนที่สองขอวันที่ 17</td><td>${SELLER_FEE} บาท (รอบเดียวครอบคลุมทั้ง 2 คน)</td></tr>
    <tr><td>วันที่ 1–9 เงียบ คนแรกขอวันที่ 10</td><td>${SELLER_FEE} บาท (เริ่มนับรอบวันที่ 10)</td></tr></table>
    <p class="note">1 บิลครอบคลุมทุกห้องในบัญชี · ครบ 30 วันแล้วไม่ตัดเงินเอง ประกาศยังแสดงตามปกติ</p></div>
  <div class="box"><h2>ประกาศของฉัน</h2>
    ${posts.map(p=>`<div class="ord"><div><b>ห้อง ${esc(p.room)}</b> · ${p.ac?'แอร์':'พัดลม'} ชั้น ${p.floor} · ${baht(p.kind==='resale'?p.ask:p.month)} บาท${p.kind==='resale'?'':'/เดือน'}<br>${pstat(p)}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${p.hidden?`<button class="btn" data-confirm="${p.id}">ยืนยันประกาศ (ห้องยังว่าง)</button>`:''}<button class="btn sec" data-close="${p.id}">ปล่อยเช่าแล้ว ปิดประกาศ</button></div></div>`).join('')||'<p class="note">ยังไม่มีประกาศ</p>'}
    <button class="btn sec" id="addPost" style="margin-top:10px">+ ลงประกาศห้องเพิ่ม</button></div>
  <div class="box"><h2>คำขอติดต่อ</h2><p class="note" style="margin:-6px 0 6px">ขั้นตอน: คุณชำระ ${SELLER_FEE} บาท + แนบสลิป → ระบบแจ้งน้องให้ชำระค่าบริการ 1.5% → เห็นเบอร์และ LINE ของกันและกัน · ระหว่างนี้ห้องถูกล็อกไว้ให้ผู้สนใจ คนอื่นขอซ้ำไม่ได้ · ชำระภายใน ${OWNER_WIN_H} ชม. (นับเวลา 08:00–20:00) ถ้าไม่ชำระ ประกาศทุกห้องของคุณจะถูกปิดชั่วคราวจนคุณกดยืนยันประกาศอีกครั้ง</p>
    ${ords.map(card).join('')||'<p class="note">ยังไม่มีคำขอ</p>'}
    <div class="demo">จำลอง: <button id="dNew">มีคำขอใหม่</button><button id="dMiss">ปล่อยคำขอหมดเวลา</button><button id="dEnd">ครบ 30 วัน</button></div></div>
  ${latest?`<div class="box"><h2>ตัวอย่างข้อความที่ส่งทาง LINE OA</h2><div class="linep"><b>🔔 มีน้องสนใจห้อง ${esc(L.find(x=>x.id===latest.lid).room)} ของคุณ!</b>น้อง${esc(latest.nick)} สนใจห้อง${esc(latest.ac)} ย้ายเข้า ${esc(latest.move)} งบ ${esc(latest.bud)} (น้องเลือกห้องคุณเป็น 1 ใน 2 ที่)<br>🔒 ห้องนี้ถูกล็อกไว้ให้น้องจนถึง ${fmtTime(latest.dl)}<br>💬 จ่าย ${SELLER_FEE} บาท ยืนยันห้องว่าง แล้วน้องจะได้รับแจ้งให้ชำระค่าบริการเพื่อคุยกับคุณ · 1 ครั้งครอบคลุมลูกค้าทุกคนใน 30 วันนี้<br>⚠ ถ้าไม่ชำระทันเวลา ประกาศจะถูกซ่อนชั่วคราว<span class="lb">จ่ายและยืนยันห้องว่าง</span></div>
    <p class="note">ช่วงแรกทีมงานจะโทรแจ้งเจ้าของหอด้วยอีกทาง</p></div>`:''}`;
}

/* จัดการประกาศ: แยกแท็บ เจ้าของหอ / ปล่อยต่อสัญญา */
export function resaleTab(){
  const me=OWN[SELF_R],posts=L.filter(l=>l.own===SELF_R&&!l.closed);
  const ords=ORD.filter(o=>posts.some(p=>p.id===o.lid)).sort((a,b)=>b.at-a.at),hid=posts.filter(p=>p.hidden);
  const pstat=p=>{const lk=lockOf(p);
    if(p.rejected)return `<span class="pill red">ไม่ผ่านการตรวจตัวตน · ${esc(p.rejectReason)} · กรุณาลงประกาศใหม่</span>`;
    if(p.pending)return `<span class="pill">${IC.clock} รอทีมงานตรวจตัวตน (ภายใน 24 ชม.)</span>`;
    if(p.hidden)return `<span class="pill red">${IC.eye} ซ่อนชั่วคราว · ไม่ได้ยืนยันคำขอทันเวลา</span>`;
    if(lk)return `<span class="pill lockp">${IC.lock} ล็อกไว้ให้ผู้สนใจ · ${lk.st==='stpay'?'รอผู้สนใจชำระ':'รอคุณยืนยัน เหลือ '+fmtLeft(lk.dl)}</span>`;
    return `<span class="pill ok">แสดงอยู่</span>`};
  const card=o=>{const p=L.find(x=>x.id===o.lid);
    return `<div class="ord"><div><b>คุณ${esc(o.nick)}</b> สนใจรับช่วงสัญญา · ย้ายเข้า ${esc(o.move)}<br><span class="note">${esc(roomName(p))} · ขอเมื่อ ${fmtTime(o.at)}</span><br>
    ${o.st==='wait'?`<span class="pill">${IC.clock} เหลือ ${fmtLeft(o.dl)} (ถึง ${fmtTime(o.dl)})</span>`:o.st==='stpay'?`<span class="pill ok">คุณชำระแล้ว · รอผู้สนใจชำระค่าบริการ</span>`:o.st==='open'?`<span class="pill ok">ติดต่อได้</span> <span class="note">โทร ${esc(o.phone)} · LINE ${esc(o.line)}</span>`:o.st==='cancelled'?`<span class="pill">ผู้สนใจยกเลิกคำขอ · เหตุผล: ${esc(o.reason)}</span>`:`<span class="pill">${o.why==='student'?'ผู้สนใจไม่ได้ชำระในเวลา · ประกาศกลับมาแสดงตามปกติ':'หมดเวลา · คืนสิทธิ์ให้ผู้สนใจแล้ว'}</span>`}</div>
    ${o.st==='wait'?`<button class="btn" data-ppay="${p.id}">จ่าย ${baht(resFee(p))} บาท ยืนยันว่ายังว่าง</button>`:o.st==='stpay'?`<div class="demo" style="border:0;margin:0;padding:0">จำลอง: <button data-stu="${o.id}">ผู้สนใจชำระแล้ว</button></div>`:''}</div>`};
  return `<h1>ประกาศขายต่อสัญญา</h1><p class="note" style="margin-bottom:16px">บัญชี ${esc(me.name)} · ${posts.length} ประกาศ · ข้อมูลตัวอย่างสำหรับทดสอบ</p>
  ${hid.length?`<div class="alert red"><b>${hid.length} ประกาศถูกซ่อนชั่วคราว</b> เพราะไม่ได้ชำระภายใน ${WIN_H} ชม. หลังมีผู้สนใจ กด "ยืนยันประกาศ" เพื่อให้กลับมาแสดงตามปกติ</div>`:''}
  <div class="box"><h2>ค่าบริการ 2% ของเงินประกัน</h2>
    <p style="margin:0 0 8px">ลงประกาศฟรี ชำระครั้งเดียวต่อประกาศ เมื่อมีผู้สนใจขอติดต่อ ภายใน ${WIN_H} ชม. ระหว่างนั้นประกาศถูกล็อกไว้ให้ผู้สนใจ</p>
    <table class="ex"><tr><th>เงินประกัน</th><th>ค่าบริการ</th></tr><tr><td>3,000 บาท</td><td>60 บาท</td></tr><tr><td>5,000 บาท</td><td>100 บาท</td></tr></table>
    <p class="note">ชำระแล้วครอบคลุมผู้สนใจทุกคนของประกาศนั้น จนกว่าจะปิดประกาศ</p></div>
  <div class="box"><h2>ประกาศของฉัน</h2>
    ${posts.map(p=>`<div class="ord"><div><b>${esc(roomName(p))}</b> · เงินประกัน ${baht(p.dep)} บาท · ราคาขายต่อ ${baht(p.ask)} บาท · สัญญาถึง ${esc(p.end||'-')}<br>
      <span class="note">ค่าบริการ ${baht(resFee(p))} บาท · ${p.paid?'ชำระแล้ว':'ยังไม่ชำระ (ชำระเมื่อมีผู้สนใจ)'}</span><br>${pstat(p)}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${p.hidden?`<button class="btn" data-confirm="${p.id}">ยืนยันประกาศ (สัญญายังว่าง)</button>`:''}<button class="btn sec" data-close="${p.id}">มีคนรับช่วงแล้ว ปิดประกาศ</button></div></div>`).join('')||'<p class="note">ยังไม่มีประกาศ</p>'}
    <button class="btn sec" id="addPostR" style="margin-top:10px">+ ลงประกาศขายต่อสัญญา</button></div>
  <div class="box"><h2>คำขอติดต่อ</h2><p class="note" style="margin:-6px 0 6px">ขั้นตอน: คุณชำระ 2% + แนบสลิป → ระบบแจ้งผู้สนใจให้ชำระค่าบริการ 1.5% → เห็นเบอร์และ LINE ของกันและกัน · ถ้าไม่ชำระภายใน ${WIN_H} ชม. ประกาศจะถูกซ่อนเป็นส่วนตัวจนคุณกดยืนยันประกาศ</p>
    ${ords.map(card).join('')||'<p class="note">ยังไม่มีคำขอ</p>'}
    <div class="demo">จำลอง: <button id="dNewR">มีคำขอใหม่</button><button id="dMissR">ปล่อยคำขอหมดเวลา</button></div></div>`;
}
export function vBanner(A){const vs=A.vst||'none';
  if(vs==='approved')return '';
  if(vs==='pending')return `<div class="alert lock-a">${IC.clock} <b>รอทีมงานตรวจสอบตัวตน</b> · ผ่านแล้วจึงลงประกาศใหม่ได้ · แจ้งผลทาง LINE ภายใน ${fmtTime(A.vdata.at+DAY)}</div>`;
  if(vs==='rejected')return `<div class="alert red"><b>ไม่ผ่านการตรวจสอบตัวตน</b> · เหตุผล: ${esc(A.vreason)}<br><button class="btn" id="goPost" style="margin-top:8px">แก้ไขและส่งข้อมูลใหม่</button></div>`;
  return `<div class="alert"><b>ยังไม่ได้ยืนยันตัวตน</b> · ต้องยืนยันตัวตน 1 ครั้งก่อนลงประกาศ<br><button class="btn" id="goPost" style="margin-top:8px">ยืนยันตัวตน</button></div>`}
export function renderSeller(){
  const hidO=L.some(l=>l.own===SELF&&l.hidden)||(OWN[SELF].ended&&!billOn(OWN[SELF])),hidR=L.some(l=>l.own===SELF_R&&l.hidden);
  $('#seller').innerHTML=`<div class="crumb">หน้าแรก › จัดการประกาศ</div>
  <div class="dtabs"><button data-tab="owner" class="${S.tab==='owner'?'on':''}">เจ้าของหอพัก${hidO?' <span class="cnt-b red">!</span>':''}</button><button data-tab="resale" class="${S.tab==='resale'?'on':''}">ปล่อยต่อสัญญา${hidR?' <span class="cnt-b red">!</span>':''}</button></div>
  ${vBanner(OWN[S.tab==='owner'?SELF:SELF_R])}${S.tab==='owner'?ownerTab():resaleTab()}`;
}

export function bindSeller(){
  $('#seller').onclick=e=>{const b=e.target.closest('button');if(!b)return;const me=OWN[SELF];
    if(b.dataset.tab){S.tab=b.dataset.tab;return renderSeller()}
    if(b.id==='goPost'){P.kind=S.tab==='resale'?'resale':'rent';return show('post')}
    if(b.dataset.ppay){const l=L.find(x=>x.id===+b.dataset.ppay);return payModal(resFee(l),`ค่าบริการประกาศขายต่อสัญญา · ${roomName(l)}`,()=>{postPay(l.id);rerender();toast('ชำระแล้ว ระบบแจ้งผู้สนใจให้ชำระค่าบริการเพื่อติดต่อคุณ')})}
    if(b.id==='dNewR'){const free=L.filter(l=>l.own===SELF_R&&visible(l)&&!lockOf(l)&&!mine(l.id));if(!free.length)return toast('ทุกประกาศมีผู้สนใจหรือถูกซ่อนอยู่');
      const o=addOrder(free[0],{nick:['ฟ้า','เจ','ปลื้ม'][ORD.length%3],move:'ม.ค. 70',bud:'ไม่ระบุ',phone:'09x-xxx-'+String(Date.now()).slice(-4),line:'-'});
      toast(o.st==='stpay'?'คำขอใหม่ ชำระค่าบริการไว้แล้ว ระบบแจ้งผู้สนใจให้ชำระต่อ':'คำขอใหม่ ประกาศถูกล็อกไว้ · แจ้งเตือนทาง LINE แล้ว');return rerender()}
    if(b.id==='dMissR'){const o=ORD.find(x=>x.st==='wait'&&L.find(l=>l.id===x.lid).own===SELF_R);if(!o)return toast('ไม่มีคำขอค้าง');expireOrder(o);rerender();return toast('หมดเวลา · ประกาศถูกซ่อนจนกว่าคุณจะยืนยันประกาศ')}
    const pay=()=>payModal(SELLER_FEE,`เปิดรอบ 30 วัน · ${me.dorm}`,()=>{ownerPay(SELF);rerender();toast('ชำระแล้ว ระบบแจ้งผู้สนใจให้ชำระค่าบริการเพื่อติดต่อคุณ')});
    if(b.dataset.stu){const o=ORD.find(x=>x.id===b.dataset.stu);if(o.st==='stpay')o.st='open';rerender();toast('น้องชำระแล้ว เห็นเบอร์และ LINE ของกันและกัน')}
    if(b.dataset.pay||b.id==='payNow')pay();
    if(b.dataset.confirm){const p=L.find(x=>x.id===+b.dataset.confirm);if(p.kind==='rent')confirmOwnerPosts(p.own);else p.hidden=false;rerender();toast(p.kind==='rent'?'ประกาศทุกห้องกลับมาแสดงตามปกติแล้ว':`ประกาศ ${p.room} กลับมาแสดงตามปกติแล้ว`)}
    if(b.dataset.close){const p=L.find(x=>x.id===+b.dataset.close);p.closed=true;ORD.forEach(o=>{if(o.lid===p.id&&(o.st==='wait'||o.st==='stpay'))o.st='expired'});rerender();toast(`ปิดประกาศห้อง ${p.room} แล้ว`)}
    if(b.id==='addPost'){P.kind='rent';show('post')}
    if(b.id==='addPostR'){P.kind='resale';show('post')}
    if(b.id==='dNew'){const free=L.filter(l=>l.own===SELF&&visible(l)&&!lockOf(l)&&!mine(l.id));if(!free.length)return toast('ทุกห้องมีผู้สนใจหรือถูกซ่อนอยู่');
      const nk=['ฟ้า','เจ','ปลื้ม','ต้น','แพรว'][ORD.length%5];
      const o=addOrder(free[0],{nick:nk,move:'มิ.ย. 70',bud:'ไม่ระบุ',phone:'09x-xxx-'+String(Date.now()).slice(-4),line:'-'});S.views+=5;
      toast(o.st==='stpay'?'คำขอใหม่ อยู่ในรอบ 30 วัน ระบบแจ้งน้องให้ชำระค่าบริการแล้ว':`คำขอใหม่ ห้อง ${free[0].room} ถูกล็อกไว้ · แจ้งเตือนทาง LINE แล้ว`);rerender()}
    if(b.id==='dMiss'){const o=ORD.find(x=>x.st==='wait'&&L.find(l=>l.id===x.lid).own===SELF);if(!o)return toast('ไม่มีคำขอค้าง');expireOrder(o);
      rerender();toast('หมดเวลา คืนสิทธิ์ให้นักศึกษา · ประกาศทุกห้องถูกปิดจนกว่าคุณจะยืนยันประกาศ')}
    if(b.id==='dEnd'){me.bill=null;me.ended=true;rerender();toast('ครบ 30 วัน ประกาศยังแสดงตามปกติ')}
  };
}
