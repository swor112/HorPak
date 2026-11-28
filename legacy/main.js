/* จุดเริ่มต้น: ผูกปุ่มทุกหน้า, ใส่คำขอตัวอย่าง, ตรวจหมดเวลาทุก 30 วินาที */
import { $ } from './dom.js';
import { st, OWN, ORD, expireStu, expireOrder, seedOrders } from './store.js';
import { bindList } from './views/list.js';
import { bindDetail } from './views/detail.js';
import { bindPost } from './views/post.js';
import { bindMine } from './views/mine.js';
import { bindSeller } from './views/seller.js';
import { bindAdmin } from './views/admin.js';
import { rerender, show, bindNav } from './nav.js';

let seeded = false;

/** เรียกครั้งเดียวหลังหน้าเว็บโหลด · คืนฟังก์ชันสำหรับหยุดตัวจับเวลา */
export function init(){
  if(!seeded){seedOrders();seeded=true}
  bindNav();bindList();bindDetail();bindPost();bindMine();bindSeller();bindAdmin();
  /* ตรวจคำขอและรอบบิลที่หมดเวลา ทุก 30 วินาที */
  const timer=setInterval(()=>{const now=Date.now();
  ORD.forEach(o=>{if(o.st==='wait'&&o.dl<=now)expireOrder(o);if(o.st==='stpay'&&o.sdl<=now)expireStu(o)});
  Object.values(OWN).forEach(o=>{if(o.bill&&o.bill<=now){o.bill=null;o.ended=true}});
  if(!$('#modal').classList.contains('on')&&!document.activeElement.matches('input,textarea,select')&&st.view!=='post')rerender()},30000);
  show(st.view);
  return ()=>clearInterval(timer);
}
