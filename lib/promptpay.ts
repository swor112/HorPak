/**
 * สร้าง payload สำหรับ QR พร้อมเพย์ (มาตรฐาน EMVCo ของธนาคารแห่งประเทศไทย)
 * ใส่จำนวนเงินในตัว QR สแกนแล้วจ่ายได้เลย ไม่ต้องพิมพ์ยอดเอง
 */
const f = (id: string, value: string) => id + value.length.toString().padStart(2, '0') + value;

function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return ((crc & 0xffff).toString(16).toUpperCase()).padStart(4, '0');
}

/** แปลงเบอร์/เลขบัตรเป็นรูปแบบที่พร้อมเพย์ใช้ */
function target(id: string): { tag: string; value: string } {
  const d = id.replace(/\D/g, '');
  if (d.length === 13) return { tag: '02', value: d }; // เลขบัตรประชาชน
  return { tag: '01', value: ('0066' + d.replace(/^0/, '')).padStart(13, '0') }; // เบอร์โทร
}

export function promptPayPayload(id: string, amount?: number): string {
  const t = target(id);
  const merchant = f('00', 'A000000677010111') + f(t.tag, t.value);
  let p =
    f('00', '01') +
    f('01', amount && amount > 0 ? '12' : '11') +
    f('29', merchant) +
    f('53', '764') +
    (amount && amount > 0 ? f('54', amount.toFixed(2)) : '') +
    f('58', 'TH');
  p += '6304';
  return p + crc16(p);
}
