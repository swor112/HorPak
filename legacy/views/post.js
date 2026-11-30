/* หน้าลงประกาศ: เลือกประเภท, ยืนยันตัวตน, กรอกประกาศ */
import { DAY, AREAS } from '@/lib/config';
import { SELLER_FEE, RES_RATE, resFee } from '../demo-fees.js';
import { SELF, SELF_R } from '@/lib/mock-data';
import { $, esc, baht, IC, fmtTime, payModal, toast } from '../dom.js';
import { OWN, L, owner, ownerPay, P, S } from '../store.js';
import { badges } from '../ui.js';
import { rerender, show } from '../nav.js';
/* ลงประกาศ: เลือกประเภทก่อน (เจ้าของหอ / ปล่อยต่อสัญญา) แต่ละแบบกรอกต่างกัน */
export function renderPost(){
  const k=P.kind,rs=k==='resale';
  $('#who').classList.toggle('hide',!!k);$('#pf').classList.toggle('hide',!k);if(!k)return;
  $('#whoTxt').textContent=rs?'ประเภท: ปล่อยต่อสัญญา':'ประเภท: เจ้าของหอพัก';
  document.querySelectorAll('#pf .r-only').forEach(x=>x.classList.toggle('hide',rs));
  document.querySelectorAll('#pf .s-only').forEach(x=>x.classList.toggle('hide',!rs));
  $('#lname').innerHTML=(rs?'ชื่อหอพักที่เช่าอยู่':'ชื่อหอพัก')+' <em>*</em>';
  $('#lsec3').textContent=rs?'รายละเอียดห้องและสัญญา':'รายละเอียดห้อง';
  $('#lmonth').innerHTML=(rs?'ค่าห้องต่อเดือนตามสัญญา (บาท)':'ค่าห้องต่อเดือน (บาท)')+' <em>*</em>';
  $('#ldep').innerHTML=(rs?'เงินประกันที่ผู้รับช่วงจะได้ต่อ (บาท)':'ค่าประกันห้อง (บาท)')+' <em>*</em>';
  $('#pfloor').innerHTML=[1,2,3,4,5,6,7,8].map(i=>`<button type="button" data-fl="${i}" class="${P.floor===i?'on':''}">${i}</button>`).join('');
  $('#pac').innerHTML=[[true,'ห้องแอร์'],[false,'ห้องพัดลม']].map(([x,n])=>`<button type="button" data-ac="${x}" class="${P.ac===x?'on':''}">${n}</button>`).join('');
  document.querySelectorAll('#paych button').forEach(b=>b.classList.toggle('on',(b.dataset.pay==='now')===P.paynow));
  updFee();
  const A=OWN[rs?SELF_R:SELF],vs=A.vst||'none';
  const doc=rs?'แนบสัญญาเช่า (ชื่อตรงกับบัตรประชาชน)':'แนบหลักฐานความเป็นเจ้าของ (บิลค่าไฟอาคาร หรือใบอนุญาตหอพัก) · ไม่บังคับ ได้ป้าย "ตรวจสอบที่พักแล้ว"';
  const lbl={line:['เชื่อมแล้ว','เชื่อมต่อ'],selfie:['แนบแล้ว','ถ่าย/แนบรูป'],doc:['แนบแล้ว','แนบไฟล์']};
  const vbtn=([x,n,req])=>`<button type="button" data-vf="${x}" class="${P.v[x]?'ok':''}"><span>${n}${req?' <em style="color:#d13c2f;font-style:normal">*</em>':''}</span><b>${lbl[x][P.v[x]?0:1]}</b></button>`;
  $('#vf').innerHTML=[['line','เชื่อมบัญชี LINE (ใช้รับแจ้งเตือนเมื่อมีผู้สนใจ)',1],['selfie','รูปถ่ายคู่กับบัตรประชาชน',1]].map(vbtn).join('');
  $('#vdoc').innerHTML=vbtn(['doc',doc,rs])+(P.docimg?`<div class="thumbs"><img src="${P.docimg}" alt=""></div>`:'');
  $('#vthumbs').innerHTML=P.selfie?`<img src="${P.selfie}" alt="">`:'';
  document.querySelectorAll('.vcode').forEach(x=>x.textContent=P.code);
  $('#vstatus').innerHTML=vs==='approved'?`<div class="alert ok">${IC.check} ยืนยันตัวตนแล้ว · ${esc(A.vname)} · กรอกประกาศต่อได้เลย</div>`
    :vs==='pending'?`<div class="alert lock-a">${IC.clock} <b>รอทีมงานตรวจสอบตัวตน</b><br>ส่งเมื่อ ${fmtTime(A.vdata.at)} · แจ้งผลทาง LINE ภายใน ${fmtTime(A.vdata.at+DAY)} · ผ่านแล้วจึงกรอกประกาศต่อได้</div><div class="demo">จำลอง: <button type="button" id="goAdmin">ไปหน้าแอดมินเพื่อตรวจ</button></div>`
    :vs==='rejected'?`<div class="alert red"><b>ไม่ผ่านการตรวจสอบตัวตน</b><br>เหตุผล: ${esc(A.vreason)}<br>แก้ไขตามเหตุผลแล้วส่งข้อมูลใหม่ด้านล่าง</div>`:'';
  $('#vbox').classList.toggle('hide',vs==='approved'||vs==='pending');
  $('#afterV').classList.toggle('hide',vs!=='approved');
  $('#vsend').textContent=vs==='rejected'?'ส่งข้อมูลใหม่ให้ทีมงานตรวจ':'ส่งข้อมูลให้ทีมงานตรวจ';
  $('#pcode').textContent=P.code;
  $('#thumbs').innerHTML=P.photos.map(u=>`<img src="${u}" alt="">`).join('');
  $('#psubmit').textContent=rs?'ลงประกาศขายต่อสัญญา':P.paynow?`ลงประกาศและชำระ ${SELLER_FEE} บาท`:'ลงประกาศ (จ่ายทีหลัง)';
}
export function updFee(){const v=+$('#pdep').value||0;
  $('#feeBox').innerHTML=v?`ค่าบริการ <b>${baht(Math.round(v*RES_RATE))} บาท</b> (2% ของเงินประกัน ${baht(v)} บาท) · ชำระครั้งเดียว เมื่อมีผู้สนใจขอติดต่อ`:'ค่าบริการ 2% ของเงินประกัน · เช่น เงินประกัน 3,000 บาท ค่าบริการ 60 บาท'}
export function fillZones(){$('#pzone').innerHTML=AREAS[$('#parea').value].z.map(z=>`<option>${z}</option>`).join('')}
export function bindPost(){
  $('#pdep').oninput=updFee;
  $('#who').onclick=e=>{const b=e.target.closest('[data-who]');if(b){P.kind=b.dataset.who;P.v.doc=false;renderPost();window.scrollTo(0,0)}};
  $('#whoChange').onclick=()=>{P.kind=null;renderPost()};
  $('#parea').innerHTML=Object.entries(AREAS).map(([k,a])=>`<option value="${k}">${a.n}</option>`).join('');fillZones();
  $('#parea').onchange=fillZones;
  $('#pf').onclick=e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.fl){P.floor=+b.dataset.fl;renderPost()}
    if(b.dataset.ac){P.ac=b.dataset.ac==='true';renderPost()}
    if(b.dataset.pay){P.paynow=b.dataset.pay==='now';renderPost()}
    if(b.dataset.vf==='line'&&!P.v.line){b.querySelector('b').textContent='กำลังเชื่อมต่อ...';setTimeout(()=>{P.v.line=true;renderPost()},700)}
    if(b.dataset.vf==='selfie')$('#fSelfie').click();
    if(b.dataset.vf==='doc')$('#fDoc').click();
    if(b.id==='goAdmin')show('admin');
  };
  $('#vsend').onclick=()=>{const rs=P.kind==='resale',A=OWN[rs?SELF_R:SELF],g=id=>$('#'+id).value.trim(),miss=[];
    if(!g('pfull'))miss.push('ชื่อ-นามสกุลตามบัตร');if(!g('vphone'))miss.push('เบอร์โทร');if(!g('vline'))miss.push('LINE ID');
    if(!P.v.line)miss.push('เชื่อมบัญชี LINE');if(!P.v.selfie)miss.push('รูปคู่บัตรประชาชน');if(!$('#pidok').checked)miss.push('ความยินยอม');
    const er=$('#verr');if(miss.length){er.textContent='กรุณากรอกให้ครบ: '+miss.join(', ');er.classList.remove('hide');return}er.classList.add('hide');
    A.vst='pending';A.vdata={name:g('pfull'),phone:g('vphone'),line:g('vline'),selfie:P.selfie,code:P.code,at:Date.now(),kind:rs?'resale':'rent'};
    P.selfie=null;P.v.selfie=false;P.v.line=false;P.code='HS-'+Math.floor(1000+Math.random()*9000);renderPost();window.scrollTo(0,0);
    toast('ส่งข้อมูลแล้ว รอทีมงานตรวจภายใน 24 ชม. จะแจ้งผลทาง LINE')};
  $('#fSelfie').onchange=e=>{const f=e.target.files[0];if(f){P.selfie=URL.createObjectURL(f);P.v.selfie=true;renderPost()}e.target.value=''};
  $('#fDoc').onchange=e=>{const f=e.target.files[0];if(f){P.docimg=f.type.startsWith('image')?URL.createObjectURL(f):null;P.v.doc=true;renderPost()}e.target.value=''};
  $('#pmapimg').onchange=e=>{P.mapimg=e.target.files[0]?URL.createObjectURL(e.target.files[0]):null};
  $('#pphotos').onchange=e=>{P.photos=[...e.target.files].slice(0,8).map(f=>URL.createObjectURL(f));renderPost()};
  $('#pf').onsubmit=e=>{e.preventDefault();
    const rs=P.kind==='resale',g=id=>$('#'+id).value.trim(),n=id=>+$('#'+id).value||0;
    const need=[['pname','ชื่อหอพัก'],['proom','เลขห้อง'],['pmonth','ค่าห้องต่อเดือน'],['pdep',rs?'เงินประกัน':'ค่าประกัน'],['pwater','ค่าน้ำ'],['pelec','ค่าไฟ']];
    if(rs)need.push(['pask','มูลค่าสัญญา'],['pend','วันสิ้นสุดสัญญา']);
    const miss=need.filter(([id])=>!g(id)).map(x=>x[1]);
    if(!P.photos.length)miss.push('รูปห้อง');
    if(rs&&!P.v.doc)miss.push('สัญญาเช่า');
    if(rs&&!$('#pconsent').checked)miss.push('ความยินยอมจากหอพัก');
    if(!$('#preal').checked)miss.push('การยืนยันข้อมูล');
    const er=$('#perr');if(miss.length){er.textContent='กรุณากรอกให้ครบ: '+miss.join(', ');er.classList.remove('hide');er.scrollIntoView({block:'center'});return}
    er.classList.add('hide');
    const acc=rs?SELF_R:SELF;
    const l={id:Date.now(),own:acc,kind:P.kind,area:$('#parea').value,zone:$('#pzone').value,name:g('pname'),room:g('proom'),floor:P.floor,ac:P.ac,month:n('pmonth'),term:rs?0:n('pterm'),dep:n('pdep'),extra:rs?0:n('pextra'),ask:rs?n('pask'):0,end:rs?g('pend'):'',water:n('pwater'),elec:n('pelec'),dist:g('pdist')||'ดูระยะทางจากหมุดแผนที่',imgs:P.photos,map:/^https?:\/\//.test(g('pmap'))?g('pmap'):'',mapimg:P.mapimg,perk:rs?'':g('pperk'),
      badges:['id',...(P.v.doc?[rs?'contract':'check']:[])],reviews:[],hidden:false,closed:false,paid:false,pname:OWN[acc].vname};
    L.push(l);
    const now=!rs&&P.paynow;
    e.target.reset();P.photos=[];P.mapimg=null;P.selfie=null;P.docimg=null;P.v={line:false,selfie:false,doc:false};P.kind=null;P.paynow=false;S.tab=rs?'resale':'owner';
    show('seller');
    if(now)payModal(SELLER_FEE,`เปิดรอบ 30 วัน · ${OWN[SELF].dorm}`,()=>{ownerPay(SELF);rerender();toast('ลงประกาศและเปิดรอบ 30 วันแล้ว ผู้สนใจติดต่อคุณได้ทันที')});
    else toast(rs?`ลงประกาศแล้ว ค่าบริการ ${baht(resFee(l))} บาท ชำระเมื่อมีผู้สนใจขอติดต่อ`:'ลงประกาศเรียบร้อย แสดงบนเว็บแล้ว จ่าย 79 บาทเมื่อมีคนขอติดต่อ');
  };

}
