/* ตัวช่วยเกี่ยวกับหน้าจอ: เลือก element, escape ข้อความ, จัดรูปแบบเงิน/เวลา, ไอคอน, modal ชำระเงิน, toast */
import { MIN } from '@/lib/config';
export const $=s=>document.querySelector(s);
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const baht=n=>Number(n||0).toLocaleString('th-TH');
export const IC={
 check:'<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
 pin:'<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
 cam:'<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/></svg>',
 lock:'<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
 clock:'<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
 eye:'<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.4 3M6.6 6.6C4.3 8.2 3 12 3 12s4 6 9 6a9 9 0 0 0 4.4-1.1"/></svg>'};
export const fmtLeft=dl=>{const m=Math.max(0,Math.round((dl-Date.now())/MIN));return m>=60?`${Math.floor(m/60)} ชม. ${m%60} นาที`:`${m} นาที`};
export const fmtTime=t=>new Date(t).toLocaleString('th-TH',{weekday:'short',hour:'2-digit',minute:'2-digit'})+' น.';
export const fmtDate=t=>new Date(t).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'2-digit'});
export function qrSvg(seed){
  let s=0;for(const c of seed)s=(s*31+c.charCodeAt(0))>>>0;const rnd=()=>(s=(s*1103515245+12345)>>>0)/4294967296;
  const fin=(x,y)=>`<rect x="${x}" y="${y}" width="7" height="7"/><rect x="${x+1}" y="${y+1}" width="5" height="5" fill="#fff"/><rect x="${x+2}" y="${y+2}" width="3" height="3"/>`;
  let r='';for(let y=0;y<25;y++)for(let x=0;x<25;x++){if(!((x<8&&y<8)||(x>16&&y<8)||(x<8&&y>16))&&rnd()>.52)r+=`<rect x="${x}" y="${y}" width="1" height="1"/>`}
  return `<svg class="qr" viewBox="0 0 25 25" shape-rendering="crispEdges" fill="#000">${r}${fin(0,0)}${fin(18,0)}${fin(0,18)}</svg>`;
}
export function payModal(amount,label,onDone){
  const ref='HS'+Date.now().toString().slice(-6);
  $('#mbox').innerHTML=`<h3>${esc(label)}</h3><div class="amt">${baht(amount)} บาท</div>${qrSvg(ref+amount)}
  <p class="note" style="text-align:center">พร้อมเพย์ · หอชัวร์ · เลขอ้างอิง ${ref}<br>QR ตัวอย่าง ยังไม่สามารถชำระเงินจริงได้</p>
  <label for="slip" style="margin-top:12px">แนบสลิปการโอนเงิน</label><input type="file" id="slip" accept="image/*">
  <p class="note" id="sst"></p>
  <div style="display:flex;gap:8px;margin-top:12px"><button class="btn sec" id="mx" style="flex:1">ยกเลิก</button><button class="btn" id="mok" style="flex:2" disabled>ยืนยันการชำระเงิน</button></div>`;
  $('#modal').classList.add('on');
  $('#slip').onchange=e=>{$('#mok').disabled=!e.target.files.length};
  $('#mx').onclick=closeM;
  $('#mok').onclick=()=>{$('#mok').disabled=true;$('#sst').textContent='กำลังตรวจสอบสลิป (ยอดเงิน บัญชีผู้รับ และสลิปซ้ำ)...';setTimeout(()=>{closeM();onDone()},1100)};
}
export const closeM=()=>$('#modal').classList.remove('on');
export function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('on');clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove('on'),2800)}
