/* ข้อมูลและกติกาหลัก: ประกาศ, บัญชี, คำขอติดต่อ, การล็อก/หมดเวลา/จ่ายเงิน */
import { DAY, MIN, WIN_H } from '@/lib/config';
import { OWNER_WIN_H } from './demo-fees.js';
import { deadline } from '@/lib/deadline';
import { SEED_OWNERS, SEED_LISTINGS } from '@/lib/mock-data';

/* สถานะที่เปลี่ยนระหว่างใช้งาน: หน้าที่เปิดอยู่, ประกาศที่กำลังดู, ข้อมูลนักศึกษาที่กรอกล่าสุด */
export const st = { view: 'list', cur: null, me: null };

/* ข้อมูลทั้งหมดอยู่ในหน่วยความจำ (รีเฟรชแล้วหาย) · เฟสถัดไปแทนที่ด้วยฐานข้อมูล */
export const OWN = structuredClone(SEED_OWNERS);
export const L = structuredClone(SEED_LISTINGS);
L.forEach(l=>{l.hidden=false;l.closed=false;if(l.kind==='resale')l.paid=false});
export const F={area:'all',zone:'all',kind:'all',ac:'all',max:'',sort:'new'};
/* คำขอติดต่อทั้งหมด · st: wait = รอเจ้าของจ่าย 79 (ล็อกห้อง) | stpay = เจ้าของจ่ายแล้ว รอนักศึกษาจ่าย 1.5% (ยังล็อก) | open = จ่ายครบ เห็นข้อมูลกัน | expired = หมดเวลา */
export const ORD=[];
export const owner=l=>OWN[l.own];
export const billOn=o=>o.bill&&o.bill>Date.now();
export const active=l=>l.kind==='resale'?!!l.paid:billOn(owner(l));
export const lockOf=l=>ORD.find(o=>o.lid===l.id&&(o.st==='wait'||o.st==='stpay'));
export const mine=lid=>[...ORD].reverse().find(o=>o.me&&o.lid===lid);
export const waitingMine=()=>ORD.filter(o=>o.me&&(o.st==='wait'||o.st==='stpay')).length;
export const visible=l=>!l.hidden&&!l.closed&&!l.pending&&!l.rejected;
export const roomName=l=>`${l.name} ห้อง ${l.room}`;

export const firstCost=l=>l.kind==='resale'?l.ask:(l.dep+(l.extra||0));
export const avg=l=>l.reviews.length?(l.reviews.reduce((a,r)=>a+r.s,0)/l.reviews.length).toFixed(1):null;
export const mapOf=l=>l.map||'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(l.name+' '+l.zone+' มหาสารคาม');
export function addOrder(l,x){const at=x.at||Date.now();
  const on=active(l),o={id:'o'+at+Math.random().toString(36).slice(2,5),lid:l.id,ac:l.ac?'แอร์':'พัดลม',at,dl:deadline(at,l.kind==='rent'?OWNER_WIN_H:WIN_H),code:'HS'+l.id+String(at).slice(-4),st:on?'stpay':'wait',...x};if(on)o.sdl=deadline(Date.now());
  ORD.push(o);return o}
export function postPay(lid){const l=L.find(x=>x.id===lid);l.paid=true;
  ORD.forEach(o=>{if(o.st==='wait'&&o.lid===lid){o.st='stpay';o.sdl=deadline(Date.now())}})}
export function ownerPay(key){OWN[key].bill=Date.now()+30*DAY;OWN[key].ended=false;
  ORD.forEach(o=>{if(o.st==='wait'&&L.find(l=>l.id===o.lid).own===key){o.st='stpay';o.sdl=deadline(Date.now())}})}
/* นักศึกษาไม่จ่ายในเวลา: คำขอหมดอายุ ห้องกลับมาให้คนอื่นขอได้ทันที (ไม่ซ่อน เพราะเจ้าของทำส่วนของตัวเองแล้ว) */
export function expireStu(o){if(o.st==='stpay'){o.st='expired';o.why='student'}}
/* หมด 3 ชม. ไม่จ่าย: คำขอหมดอายุ ห้องกลับสถานะปกติ แต่ถูกซ่อนเป็นส่วนตัว จนเจ้าของกดยืนยันประกาศอีกครั้ง */
export function expireOrder(o){if(o.st!=='wait')return;o.st='expired';const l=L.find(x=>x.id===o.lid);
  /* เจ้าของหอไม่จ่ายใน 2 ชม.: ปิดทุกประกาศของบัญชีนี้ และคืนสิทธิ์ให้ทุกคนที่รออยู่ จนกว่าเจ้าของจะกดยืนยันประกาศ */
  if(l.kind==='rent'){L.forEach(x=>{if(x.own===l.own&&!x.closed){x.hidden=true;x.hiddenAt=Date.now()}});
    ORD.forEach(x=>{if(x.st==='wait'&&L.find(y=>y.id===x.lid).own===l.own)x.st='expired'})}
  /* คนขายต่อสัญญาไม่จ่าย: ซ่อนเฉพาะประกาศนั้น */
  else{l.hidden=true;l.hiddenAt=Date.now()}}
/* เจ้าของหอยืนยันประกาศ: เปิดทุกประกาศของบัญชีกลับมา */
export function confirmOwnerPosts(own){L.forEach(x=>{if(x.own===own)x.hidden=false})}
export const P={kind:null,floor:1,ac:true,paynow:false,v:{line:false,selfie:false,doc:false},photos:[],code:'HS-'+Math.floor(1000+Math.random()*9000)};
export const S={views:128,tab:'owner'};
export const ADM=[];
/* คำขอตัวอย่างตอนเปิดเว็บ */
export function seedOrders(){const t1=Date.now()-40*MIN,t2=Date.now()-150*MIN;
  addOrder(L.find(l=>l.id===9),{nick:'มายด์',move:'ม.ค. 70',bud:'3,000–3,500',phone:'09x-xxx-4471',line:'mind.msu',at:t1});
  addOrder(L.find(l=>l.id===10),{nick:'บอส',move:'มิ.ย. 70',bud:'ไม่ระบุ',phone:'08x-xxx-8820',line:'boss.k',at:t2});
  addOrder(L.find(l=>l.id===7),{nick:'เบล',move:'ธ.ค. 69',bud:'2,500–3,000',phone:'09x-xxx-3390',line:'bell.msu',at:Date.now()-25*MIN})}
