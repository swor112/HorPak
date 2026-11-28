/* ชิ้นส่วน HTML ที่ใช้หลายหน้า: รูป, ป้าย, สถานะ, กล่องราคา, ห้องใกล้เคียง */
import { AREAS, KINDS, BADGE } from '@/lib/config';
import { esc, baht, IC } from './dom.js';
import { L, active, lockOf, mine, visible, roomName } from './store.js';
export const title=l=>`${l.kind==='resale'?'ขายต่อสัญญา ':''}ห้อง${l.ac?'แอร์':'พัดลม'} ชั้น ${l.floor}${l.kind==='rent'?' ว่างพร้อมเข้าอยู่':''}`;
export const locTxt=l=>`โซน${esc(l.zone)}, ${AREAS[l.area].n}, มหาสารคาม`;
export const photo=(l,i=0,lbl=true)=>`<div class="photo" style="background:linear-gradient(135deg,hsl(${(l.id*53+i*20)%360} 28% 86%),hsl(${(l.id*53+i*20+30)%360} 22% 74%))">${l.imgs&&l.imgs[i]?`<img src="${l.imgs[i]}" alt="รูปห้อง">`:IC.cam}${lbl&&i===0?`<span class="lbl ${l.kind==='resale'?'rs':''}">${KINDS[l.kind]}</span>`:''}${i===0?`<span class="cnt">1/${l.imgs?l.imgs.length:0}</span>`:''}</div>`;
export const badges=l=>l.badges.map(b=>`<span class="vb">${IC.check}${BADGE[b]}</span>`).join('')+(active(l)?`<span class="vb">${IC.clock}หอยืนยันไว</span>`:'');
export const statusPill=l=>{const m=mine(l.id),lk=lockOf(l);
  if(m&&m.st==='open')return `<span class="pill ok">ติดต่อได้แล้ว</span>`;
  if(m&&m.st==='stpay')return `<span class="pill ok">หอยืนยันแล้ว · รอคุณชำระ</span>`;
  if(lk)return `<span class="pill lockp">${IC.lock} ${lk.me?'ล็อกไว้ให้คุณ · รอหอยืนยัน':'มีผู้สนใจกำลังติดต่อ'}</span>`;
  return ''};
export const priceBox=l=>l.kind==='resale'?`<div class="price">${baht(l.ask)} <small>บาท</small></div><div class="note" style="margin:0">ราคาขายต่อสัญญา · ค่าห้อง ${baht(l.month)} บาท/เดือน</div>`:`<div class="price">${baht(l.month)} <small>บาท/เดือน</small></div><div class="note" style="margin:0">${l.term?'เทอมละ '+baht(l.term)+' บาท':'รายเดือน'}</div>`;

export const nearby=l=>{const n=L.filter(x=>x.id!==l.id&&visible(x)&&x.kind===l.kind&&x.area===l.area&&!lockOf(x)&&!mine(x.id)).sort((a,b)=>(b.own===l.own)-(a.own===l.own)||(b.zone===l.zone)-(a.zone===l.zone)).slice(0,3);
  return n.length?`<div class="sug"><div class="note" style="margin:0">ห้องอื่นที่ยังขอติดต่อได้</div>${n.map(x=>`<button data-go="${x.id}"><span>${esc(roomName(x))} · ${x.ac?'แอร์':'พัดลม'}</span><b>${baht(x.kind==='resale'?x.ask:x.month)} บ.</b></button>`).join('')}</div>`:''};
