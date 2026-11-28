/* หน้า "คำขอของฉัน" (นักศึกษา) */
import { MAX_REQ } from '@/lib/config';
import { $, esc, IC, fmtLeft, fmtTime } from '../dom.js';
import { st, L, ORD, mine, waitingMine, roomName } from '../store.js';
import { title } from '../ui.js';
import { show } from '../nav.js';
/* คำขอของฉัน (นักศึกษา) */
export function renderMine(){
  const my=ORD.filter(o=>o.me).sort((a,b)=>b.at-a.at);
  const pill={wait:o=>`<span class="pill lockp">${IC.lock} ล็อกไว้ให้คุณ · รอหอยืนยัน เหลือ ${fmtLeft(o.dl)}</span>`,stpay:o=>`<span class="pill ok">หอยืนยันแล้ว · ชำระภายใน ${fmtTime(o.sdl)}</span>`,open:()=>`<span class="pill ok">ติดต่อได้แล้ว</span>`,expired:o=>`<span class="pill">${o.why==='student'?'ไม่ได้ชำระในเวลา · หมดอายุ':'หมดเวลา · คืนสิทธิ์แล้ว'}</span>`,cancelled:o=>`<span class="pill">คุณยกเลิกแล้ว · ${esc(o.reason)}</span>`};
  $('#mine').innerHTML=`<div class="crumb">หน้าแรก › คำขอของฉัน</div><h1>คำขอของฉัน</h1>
  <p class="note" style="margin-bottom:16px">ขอติดต่อได้พร้อมกันสูงสุด ${MAX_REQ} ห้อง · ตอนนี้ใช้ไป <b style="color:var(--ink)">${waitingMine()}/${MAX_REQ}</b> · ชำระค่าบริการ 1.5% หลังหอยืนยันเท่านั้น</p>
  <div class="box">${my.length?my.map(o=>{const l=L.find(x=>x.id===o.lid);return `<div class="ord"><div><b>${esc(roomName(l))}</b> · ${title(l)}<br><span class="note">ส่งคำขอ ${fmtTime(o.at)} · ย้ายเข้า ${esc(o.move)}</span><br>${pill[o.st](o)}</div><button class="btn ${o.st==='stpay'?'':'sec'}" data-go="${l.id}">${o.st==='stpay'?'ชำระค่าบริการ':'ดูประกาศ'}</button></div>`}).join(''):'<p class="note">ยังไม่มีคำขอ เลือกห้องที่สนใจแล้วกด "ขอติดต่อห้องนี้"</p>'}</div>`;
}

export function bindMine(){
  $('#mine').onclick=e=>{const b=e.target.closest('[data-go]');if(b){st.cur=+b.dataset.go;show('detail')}};
}
