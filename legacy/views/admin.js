/* หน้าแอดมิน: ตรวจตัวตนผู้ลงประกาศ + สถิติเหตุผลการยกเลิก */
import { DAY, REJECT_REASONS as REJ } from '@/lib/config';
import { $, esc, fmtTime, toast } from '../dom.js';
import { OWN, ORD, ADM } from '../store.js';
import { rerender } from '../nav.js';
/* หน้าแอดมิน (Mark): ตรวจตัวตนผู้ลงประกาศด้วยตนเอง อนุมัติ / ไม่อนุมัติพร้อมเหตุผล + ดูเหตุผลการยกเลิก */
export function renderAdmin(){
  const pend=Object.entries(OWN).filter(([k,a])=>a.vst==='pending').sort((x,y)=>x[1].vdata.at-y[1].vdata.at);
  const cnt={};ORD.filter(o=>o.st==='cancelled').forEach(o=>cnt[o.reason]=(cnt[o.reason]||0)+1);
  $('#admin').innerHTML=`<div class="crumb">หน้าแรก › แอดมิน</div><h1>หน้าแอดมิน</h1><p class="note" style="margin-bottom:16px">สำหรับ Mark ตรวจตัวตนผู้ลงประกาศด้วยตนเอง · ผู้ลงประกาศกรอกประกาศต่อได้หลังคุณอนุมัติเท่านั้น · ตรวจเสร็จระบบลบรูปบัตรทิ้ง</p>
  <div class="box adm"><h2>รอตรวจตัวตน (${pend.length})</h2>
  ${pend.length?pend.map(([k,a])=>{const v=a.vdata;return `<div class="ord" style="display:block"><b>${esc(v.name)}</b> · ${v.kind==='resale'?'ปล่อยต่อสัญญา':'เจ้าของหอพัก'}<br>
    <span class="note">โทร ${esc(v.phone)} · LINE ${esc(v.line)} · ส่งเมื่อ ${fmtTime(v.at)} · ตรวจภายใน ${fmtTime(v.at+DAY)}</span>
    <div class="imgs">${v.selfie?`<img src="${v.selfie}" alt="รูปคู่บัตร">`:'<span class="note">ไม่มีรูป</span>'}</div>
    <b style="font-size:14px">เช็กก่อนอนุมัติ</b><ul><li>หน้าคนในรูปตรงกับรูปบนบัตร</li><li>เห็นรหัส <b>${esc(v.code)}</b> ในรูป</li><li>ชื่อบนบัตรตรงกับ "${esc(v.name)}"</li><li>บัตรยังไม่หมดอายุ</li></ul>
    <button class="btn" data-ok="${k}" style="width:100%">อนุมัติ</button>
    <div style="border-top:1px dashed var(--line);margin-top:12px;padding-top:12px"><label for="rj${k}">ไม่ผ่าน · เหตุผล <em>*</em></label><select id="rj${k}">${REJ.map(r=>`<option>${r}</option>`).join('')}</select>
    <label for="rt${k}" style="margin-top:8px">รายละเอียดเพิ่มเติม (ผู้ลงประกาศจะเห็นข้อความนี้)</label><textarea id="rt${k}" rows="2" placeholder="เช่น รูปมืดไป ถ่ายใหม่ในที่สว่าง"></textarea>
    <button class="btn sec" data-no="${k}" style="width:100%;margin-top:8px">ไม่ผ่าน · ส่งเหตุผลให้ผู้ลงประกาศ</button></div></div>`}).join(''):'<p class="note">ไม่มีรายการรอตรวจ ลองกด "ลงประกาศฟรี" แล้วส่งข้อมูลยืนยันตัวตน เพื่อดูขั้นตอน</p>'}</div>
  ${ADM.length?`<div class="box"><h2>ตรวจล่าสุด</h2>${ADM.slice(-5).reverse().map(x=>`<div class="ord"><div><b>${esc(x.name)}</b> · ${x.kind==='resale'?'ปล่อยต่อสัญญา':'เจ้าของหอพัก'} · ${fmtTime(x.at)}<br><span class="pill ${x.ok?'ok':'red'}">${x.ok?'อนุมัติแล้ว':'ไม่ผ่าน · '+esc(x.reason)}</span> <span class="note">ลบรูปบัตรแล้ว</span></div></div>`).join('')}</div>`:''}
  <div class="box"><h2>เหตุผลที่นักศึกษายกเลิกคำขอ</h2>${Object.keys(cnt).length?`<table class="ex"><tr><th>เหตุผล</th><th>ครั้ง</th></tr>${Object.entries(cnt).sort((a,b)=>b[1]-a[1]).map(([r,c])=>`<tr><td>${esc(r)}</td><td>${c}</td></tr>`).join('')}</table>`:'<p class="note">ยังไม่มีการยกเลิก</p>'}<p class="note">ถ้า "รอนานเกินไป" มากที่สุด แปลว่าผู้ลงประกาศตอบช้า ควรโทรตามหรือปรับกรอบเวลา</p></div>`;
}
export function bindAdmin(){
  $('#admin').onclick=e=>{const b=e.target.closest('button');if(!b)return;
    const k=b.dataset.ok||b.dataset.no;if(!k)return;const a=OWN[k],v=a.vdata;
    if(b.dataset.ok){a.vst='approved';a.vname=v.name;a.phone=v.phone;a.line=v.line;v.selfie=null;ADM.push({name:v.name,kind:v.kind,ok:true,at:Date.now()});toast('อนุมัติแล้ว แจ้งผู้ลงประกาศทาง LINE · ลบรูปบัตรแล้ว')}
    else{const r=$('#rj'+k).value,t=$('#rt'+k).value.trim();if(r==='อื่นๆ'&&!t)return toast('เลือก "อื่นๆ" ต้องเขียนรายละเอียดด้วย');
      a.vst='rejected';a.vreason=r==='อื่นๆ'?t:(t?`${r} · ${t}`:r);v.selfie=null;ADM.push({name:v.name,kind:v.kind,ok:false,reason:a.vreason,at:Date.now()});toast('ไม่ผ่าน ส่งเหตุผลให้ผู้ลงประกาศทาง LINE แล้ว · ลบรูปบัตรแล้ว')}
    rerender()};


}
