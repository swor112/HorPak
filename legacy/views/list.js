/* หน้าแรก: ช่องค้นหา + รายการประกาศ */
import { AREAS, KINDS } from '@/lib/config';
import { $, esc, baht, IC } from '../dom.js';
import { st, L, F, visible, avg } from '../store.js';
import { title, locTxt, photo, badges, statusPill } from '../ui.js';
import { show } from '../nav.js';
export function renderSearch(){
  $('#tabs').innerHTML=Object.entries(KINDS).map(([k,n])=>`<button data-k="${k}" class="${F.kind===k?'on':''}">${n}</button>`).join('');
  $('#sArea').innerHTML=`<option value="all">ทั้งจังหวัด</option>`+Object.entries(AREAS).map(([k,a])=>`<option value="${k}" ${F.area===k?'selected':''}>${a.n}</option>`).join('');
  const zs=F.area==='all'?[]:AREAS[F.area].z;
  $('#sZone').innerHTML=`<option value="all">ทุกโซน</option>`+zs.map(z=>`<option ${F.zone===z?'selected':''}>${z}</option>`).join('');
  $('#sZone').disabled=F.area==='all';
  $('#sAc').value=F.ac;$('#sMax').value=F.max;$('#sSort').value=F.sort;
  $('#quick').innerHTML='โซนยอดนิยม: '+[['mu','ขามเรียง'],['mu','ท่าขอนยาง'],['mu','หน้าป้าย'],['city','ราชภัฏ'],['city','เทคนิค'],['city','อาชีว']].map(([a,z])=>`<button data-a="${a}" data-z="${z}" class="${F.zone===z?'on':''}">${z}</button>`).join('');
  document.querySelectorAll('nav.menu button').forEach(b=>b.classList.toggle('on',b.dataset.v==='list'&&b.dataset.k===F.kind&&st.view==='list'));
}
export function renderList(){
  let r=L.filter(l=>visible(l)&&(F.area==='all'||l.area===F.area)&&(F.zone==='all'||l.zone===F.zone)&&(F.kind==='all'||l.kind===F.kind)&&(F.ac==='all'||(F.ac==='air')===l.ac)&&(!F.max||l.month<=+F.max));
  if(F.sort==='lo')r.sort((a,b)=>a.month-b.month);if(F.sort==='hi')r.sort((a,b)=>b.month-a.month);if(F.sort==='rev')r.sort((a,b)=>b.reviews.length-a.reviews.length);
  if(F.sort==='new')r.sort((a,b)=>b.id-a.id);
  $('#crumb').textContent=['หน้าแรก','มหาสารคาม',F.area!=='all'?AREAS[F.area].n:null,F.zone!=='all'?'โซน'+F.zone:null].filter(Boolean).join(' › ');
  $('#count').innerHTML=`พบ <b>${r.length}</b> ประกาศ${F.kind!=='all'?' · '+KINDS[F.kind]:''}`;
  $('#kAll').textContent=L.filter(visible).length;
  $('#list').innerHTML=r.length?r.map((l,k)=>`<article class="item" data-id="${l.id}" tabindex="0" style="animation-delay:${Math.min(k,8)*60}ms">
    ${photo(l)}
    <div class="info"><h3>${esc(l.name)}</h3><div style="font-size:14px;font-weight:500">${title(l)} · ห้อง ${esc(l.room)}</div>
      <div class="loc">${IC.pin}${locTxt(l)} · ${esc(l.dist)}</div>
      <div class="facts"><span><i>ประกัน</i> ${baht(l.dep)} บ.</span><span><i>ค่าน้ำ</i> ${l.water} บ./หน่วย</span><span><i>ค่าไฟ</i> ${l.elec} บ./หน่วย</span>${l.kind==='resale'?`<span><i>สัญญาถึง</i> ${esc(l.end||'-')}</span>`:''}</div>
      <div class="badges">${statusPill(l)}${badges(l)}${avg(l)?`<span class="rate"><span class="stars">★</span> <b>${avg(l)}</b> (${l.reviews.length} รีวิว)</span>`:''}</div>
    </div>
    <div class="pr">${l.kind==='resale'?`<div><div class="price">${baht(l.ask)} <small>บาท</small></div><div class="s">ราคาขายต่อ · ค่าห้อง ${baht(l.month)}/ด.</div></div>`:`<div><div class="price">${baht(l.month)} <small>บาท/เดือน</small></div><div class="s">${l.term?'เทอมละ '+baht(l.term)+' บาท':'รายเดือน'}</div></div>`}</div>
  </article>`).join(''):`<div class="empty">ไม่พบประกาศตามเงื่อนไข ลองเปลี่ยนโซนหรือเพิ่มงบประมาณ</div>`;
}

export function bindList(){
  const upd=()=>{renderSearch();renderList()};
  $('#tabs').onclick=e=>{const b=e.target.closest('button');if(b){F.kind=b.dataset.k;upd()}};
  $('#sArea').onchange=e=>{F.area=e.target.value;F.zone='all';upd()};
  $('#sZone').onchange=e=>{F.zone=e.target.value;upd()};
  $('#sAc').onchange=e=>{F.ac=e.target.value;upd()};
  $('#sMax').onchange=e=>{F.max=e.target.value;upd()};
  $('#sSort').onchange=e=>{F.sort=e.target.value;renderList()};
  $('#go').onclick=()=>$('#crumb').scrollIntoView({behavior:'smooth'});
  $('#quick').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(F.zone===b.dataset.z){F.area='all';F.zone='all'}else{F.area=b.dataset.a;F.zone=b.dataset.z}upd()};
  const openItem=e=>{const c=e.target.closest('.item');if(c){st.cur=+c.dataset.id;show('detail')}};
  $('#list').onclick=openItem;$('#list').onkeydown=e=>{if(e.key==='Enter')openItem(e)};
}
