import { DAY } from './config';
import type { Listing, Owner } from './types';

/* ข้อมูลตัวอย่างสำหรับต้นแบบ · เฟสถัดไปจะย้ายไปเก็บในฐานข้อมูล */

/** บัญชีผู้ลงประกาศ: 1 บัญชีลงได้หลายห้อง · บิล 79 บาท/30 วัน คิดต่อบัญชี */
export const SEED_OWNERS: Record<string, Owner> = {
 sp:{vst:'none',name:'สมพร ใจดี',dorm:'บ้านสวนแสงจันทร์',phone:'08x-xxx-1204',line:'baansuan.mk',bill:null,ended:false},
 wp:{name:'วิภาวรรณ ทองดี',dorm:'ป้ายเพลส',phone:'08x-xxx-7788',line:'paiplace',bill:Date.now()+12*DAY},
 ns:{vst:'none',name:'ณัฐวุฒิ ศรีสุข',phone:'09x-xxx-5521',line:'nut.ms'},dg:{name:'แดง มีสุข',phone:'08x-xxx-3311',line:'daeng.apt'},
 pk:{name:'ปิยะพร แก้วดี',phone:'09x-xxx-8813',line:'piya.p'},pw:{name:'ประเสริฐ วงศ์ไทย',phone:'08x-xxx-4402',line:'rp.mansion'},
 sn:{name:'สุนีย์ บุญมา',phone:'08x-xxx-9002',line:'sunee.b'},tk:{name:'ธนากร พลเยี่ยม',phone:'09x-xxx-2150',line:'tk.ploy'}};

/** บัญชีที่ "ล็อกอินอยู่" ในต้นแบบ: เจ้าของหอ (sp) และคนปล่อยต่อสัญญา (ns) */
export const SELF = 'sp';
export const SELF_R = 'ns';

export const SEED_LISTINGS: Listing[] = [
 {id:10,own:'sp',imgs:['/rooms/10-1.jpg','/rooms/10-2.jpg','/rooms/10-3.jpg'],kind:'rent',area:'mu',zone:'ขามเรียง',name:'บ้านสวนแสงจันทร์',room:'110',floor:1,ac:false,month:2300,term:11500,dep:2000,extra:2300,water:18,elec:7,dist:'ห่าง มมส ประมาณ 800 ม.',perk:'ซักผ้าฟรี 3 ครั้ง',badges:['id','check'],reviews:[]},
 {id:9,own:'sp',imgs:['/rooms/9-1.jpg','/rooms/9-2.jpg','/rooms/9-3.jpg'],kind:'rent',area:'mu',zone:'ขามเรียง',name:'บ้านสวนแสงจันทร์',room:'305',floor:3,ac:true,month:3400,term:17000,dep:3000,extra:3400,water:18,elec:7,dist:'ห่าง มมส ประมาณ 800 ม.',perk:'ซักผ้าฟรี 3 ครั้ง',badges:['id','check'],reviews:[]},
 {id:8,own:'sp',imgs:['/rooms/8-1.jpg','/rooms/8-2.jpg','/rooms/8-3.jpg'],kind:'rent',area:'mu',zone:'ขามเรียง',name:'บ้านสวนแสงจันทร์',room:'204',floor:2,ac:true,month:3200,term:16000,dep:3000,extra:3200,water:18,elec:7,dist:'ห่าง มมส ประมาณ 800 ม.',perk:'ซักผ้าฟรี 3 ครั้ง',badges:['id','check'],reviews:[{n:'นักศึกษาปี 1',s:5,t:'ห้องตรงตามรูป เจ้าของตอบเร็ว ค่าไฟไม่แพง'},{n:'นักศึกษาปี 3',s:4,t:'เงียบ เหมาะกับอ่านหนังสือ ที่จอดรถค่อนข้างน้อย'}]},
 {id:7,own:'ns',imgs:['/rooms/7-1.jpg','/rooms/7-2.jpg','/rooms/7-3.jpg'],kind:'resale',area:'mu',zone:'ท่าขอนยาง',name:'หอพักริมบึง',room:'01',floor:1,ac:true,month:2900,term:0,dep:4000,extra:0,ask:3500,end:'2027-05',water:20,elec:8,dist:'ห่าง มมส ประมาณ 1.5 กม.',badges:['id','contract'],reviews:[{n:'นักศึกษาปี 2',s:4,t:'รับช่วงสัญญาต่อ ได้ห้องตามที่ตกลงไว้'}]},
 {id:6,own:'wp',imgs:['/rooms/6-1.jpg','/rooms/6-2.jpg','/rooms/6-3.jpg'],kind:'rent',area:'mu',zone:'หน้าป้าย',name:'ป้ายเพลส',room:'512',floor:5,ac:true,month:3900,term:19500,dep:5000,extra:3900,water:18,elec:7,dist:'ห่างป้าย มมส ประมาณ 300 ม.',perk:'น้ำดื่มฟรี 2 แพ็ก',badges:['id','check'],reviews:[]},
 {id:5,own:'dg',imgs:['/rooms/5-1.jpg','/rooms/5-2.jpg','/rooms/5-3.jpg'],kind:'rent',area:'mu',zone:'ขามเรียง',name:'แดงอพาร์ทเมนท์',room:'108',floor:1,ac:false,month:2200,term:11000,dep:2000,extra:2200,water:15,elec:6,dist:'ห่าง มมส ประมาณ 1.2 กม.',badges:['id'],reviews:[{n:'นักศึกษาปี 1',s:5,t:'ราคาประหยัด เจ้าของดูแลดี'}]},
 {id:4,own:'pk',imgs:['/rooms/4-1.jpg','/rooms/4-2.jpg','/rooms/4-3.jpg'],kind:'resale',area:'mu',zone:'อื่นๆ',name:'กรีนวิว เรสซิเดนซ์',room:'307',floor:3,ac:true,month:3500,term:0,dep:6000,extra:0,ask:4800,end:'2027-03',water:20,elec:8,dist:'ห่าง มมส ประมาณ 2.5 กม.',badges:['id','contract'],reviews:[]},
 {id:3,own:'pw',imgs:['/rooms/3-1.jpg','/rooms/3-2.jpg','/rooms/3-3.jpg'],kind:'rent',area:'city',zone:'ราชภัฏ',name:'ราชพฤกษ์แมนชั่น',room:'402',floor:4,ac:true,month:3000,term:15000,dep:3000,extra:3000,water:18,elec:7,dist:'ห่าง มรภ.มหาสารคาม ประมาณ 600 ม.',perk:'ลดค่าห้องเดือนแรก 100 บาท',badges:['id','check'],reviews:[{n:'พนักงานบริษัท',s:4,t:'เดินทางเข้าตัวเมืองสะดวก ประมาณ 10 นาที'}]},
 {id:2,own:'sn',imgs:['/rooms/2-1.jpg','/rooms/2-2.jpg','/rooms/2-3.jpg'],kind:'rent',area:'city',zone:'เทคนิค',name:'บ้านพักสุนีย์',room:'02',floor:1,ac:false,month:1800,term:9000,dep:1500,extra:1800,water:15,elec:6,dist:'ห่างวิทยาลัยเทคนิค ประมาณ 400 ม.',badges:['id'],reviews:[]},
 {id:1,own:'tk',imgs:['/rooms/1-1.jpg','/rooms/1-2.jpg','/rooms/1-3.jpg'],kind:'resale',area:'city',zone:'อาชีว',name:'ทรัพย์ทวีอพาร์ทเมนท์',room:'215',floor:2,ac:true,month:2700,term:0,dep:3000,extra:0,ask:2500,end:'2027-02',water:18,elec:7,dist:'ห่างวิทยาลัยอาชีวศึกษา ประมาณ 700 ม.',badges:['id','contract'],reviews:[]}
];
