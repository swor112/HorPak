/**
 * โค้ดเครื่องหมาย DBD Registered จากกรมพัฒนาธุรกิจการค้า (อีเมล 29 ธ.ค. 2569)
 * กรมห้ามแก้โค้ดนี้ และให้วางเฉพาะเว็บที่จดทะเบียนไว้ (www.horsure.com ซึ่งส่งต่อมาที่ horsure.com)
 */
export const DBD_CODE = `<a href='https://dbdregistered.dbd.go.th/api/public/shopinfo?param=A43AE33003669D2A6CEF96C1B185D320AFFEB6C9B40396AC801365E8EFC8F935' target="_blank">
<img src='https://dbdregistered.dbd.go.th/api/public/banner?param=A43AE33003669D2A6CEF96C1B185D320AFFEB6C9B40396AC801365E8EFC8F935' />
</a>`;

/** แสดงเครื่องหมายได้เฉพาะโดเมนที่จดทะเบียน ไม่แสดงบน vercel.app หรือ localhost */
export const isDbdHost = (host: string | null | undefined) => /^(www\.)?horsure\.com$/i.test(host ?? '');
