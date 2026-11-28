/* การนำทางระหว่างหน้า (ยังเป็นหน้าเดียว สลับ section) */
import { SELF, SELF_R } from '@/lib/mock-data';
import { $, closeM } from './dom.js';
import { st, OWN, L, F, billOn, mine, waitingMine, P } from './store.js';
import { renderSearch, renderList } from './views/list.js';
import { renderDetail } from './views/detail.js';
import { renderPost } from './views/post.js';
import { renderMine } from './views/mine.js';
import { renderSeller } from './views/seller.js';
import { renderAdmin } from './views/admin.js';
/* การนำทาง */
export function rerender(){if(st.view==='list'){renderSearch();renderList()}if(st.view==='detail')renderDetail();if(st.view==='post')renderPost();if(st.view==='seller')renderSeller();if(st.view==='mine')renderMine();if(st.view==='admin')renderAdmin();
  const n=waitingMine();$('#mineBtn').innerHTML='คำขอของฉัน'+(n?`<span class="cnt-b">${n}</span>`:'');
  const me=OWN[SELF],warn=(me.ended&&!billOn(me))||L.some(l=>(l.own===SELF||l.own===SELF_R)&&l.hidden);
  $('#sellerBtn').innerHTML='จัดการประกาศ'+(warn?'<span class="cnt-b red">!</span>':'')}
export function show(v){st.view=v;['list','detail','post','seller','mine','admin'].forEach(x=>$('#v-'+x).classList.toggle('hide',x!==v));
  document.querySelectorAll('nav.menu button').forEach(b=>b.classList.toggle('on',b.dataset.v===v&&v!=='list'));
  rerender();window.scrollTo(0,0)}
export function bindNav(){
  document.querySelector('nav.menu').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.k)F.kind=b.dataset.k;if(b.dataset.v==='post')P.kind=null;show(b.dataset.v)};
  $('#adminLink').onclick=e=>{e.preventDefault();show('admin')};
  $('#home').onclick=()=>{Object.assign(F,{area:'all',zone:'all',kind:'all'});show('list')};
  $('#modal').onclick=e=>{if(e.target.id==='modal')closeM()};
  document.onkeydown=e=>{if(e.key==='Escape')closeM()};
}
