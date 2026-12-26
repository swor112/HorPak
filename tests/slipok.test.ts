import { describe, expect, it } from 'vitest';
import { judge, maskedMatch, quotaStatus, receiverCheck, reject } from '@/supabase/functions/_shared/slipok';

/* คำตอบตัวอย่างตามคู่มือ SlipOK API Guide v1.13 */
const own = { promptpay: '0630344102', account: '1234567890' };
const order = { fee: 90, ref: 'HS12' };
const slip = (o: object = {}) => ({
  success: true, message: '✅', transRef: '010092101507665143', sendingBank: '004', receivingBank: '014', transDate: '20261224', transTime: '10:15:07', amount: 90,
  sender: { displayName: 'นาย ธนาคาร ก', name: 'Mr. Thanakarn K', proxy: { type: null, value: null }, account: { type: 'BANKAC', value: 'xxx-x-x0209-x' } },
  receiver: { displayName: 'หอชัวร์', name: 'HorSure', proxy: { type: 'MSISDN', value: '063xxx4102' }, account: { type: 'BANKAC', value: 'xxx-x-x3109-x' } }, ...o,
});
const to = (proxy: string, account = '') => ({ receiver: { displayName: 'ผู้รับ ท', name: '', proxy: { type: 'MSISDN', value: proxy }, account: { type: 'BANKAC', value: account } } });
const ok = (o?: object) => judge(200, { success: true, data: slip(o) }, order, own);
const fail = (code: number, message = 'x', data?: object, http = 400) => judge(http, { code, message, data }, order, own);

describe('เลขบัญชีที่ปิดบางหลัก', () => {
  it.each([
    ['063xxx4102', 'match'], ['063-XXX-4102', 'match'], ['xxxxxx4102', 'match'], ['0630344102', 'match'],
    ['086xxx7894', 'mismatch'], ['063xxx4103', 'mismatch'],
    ['+66-63-xxx-4102', 'match'], ['0066630344102', 'match'], ['66-89-999-9999', 'mismatch'],
    ['xxxxxxx102', 'unknown'], ['xxx4102', 'unknown'], ['', 'unknown'], [null, 'unknown'], ['xxxxxxxxxx', 'unknown'],
  ])('%s → %s', (v, want) => expect(maskedMatch(v, own.promptpay)).toBe(want));

  it('พร้อมเพย์ชี้ขาด · เลขบัญชีธนาคารใช้ยืนยันได้ แต่ไม่ใช้ปฏิเสธ', () => {
    expect(receiverCheck(to('086xxx7894', 'xxx-x-x6789-x').receiver, own)).toBe('mismatch');
    expect(receiverCheck(to('', 'xxx-x-x6789-x').receiver, own)).toBe('match');
    expect(receiverCheck(to('', 'xxx-x-x6789-x').receiver, { promptpay: own.promptpay })).toBe('unknown');
    expect(receiverCheck(to('', 'xxx-x-x3109-x').receiver, own)).toBe('unknown');
    expect(receiverCheck(undefined, own)).toBe('unknown');
  });
});

describe('สลิปผ่าน', () => {
  it('ยอดตรง ผู้รับตรง มีเลขอ้างอิง → อนุมัติ', () => {
    expect(ok()).toEqual({ act: 'approve', transRef: '010092101507665143', amount: 90, check: {
      transRef: '010092101507665143', amount: 90, transDate: '20261224', transTime: '10:15:07', sendingBank: '004', receivingBank: '014', sender: 'นาย ธนาคาร ก', receiver: 'หอชัวร์' } });
  });
  it('SlipOK ว่าผ่าน แต่ยอดหรือผู้รับไม่ใช่ของเรา → ไม่อนุมัติ', () => {
    expect(ok({ amount: 89.5 })).toMatchObject({ act: 'reject', code: 1013 });
    expect(ok({ amount: null })).toMatchObject({ act: 'reject', code: 1013 });
    expect(ok({ amount: 'NaN' })).toMatchObject({ act: 'reject', code: 1013 });
    expect(ok(to('086xxx7894'))).toMatchObject({ act: 'reject', code: 1014 });
  });
  it('ยืนยันผู้รับไม่ได้ หรือไม่มีเลขอ้างอิง → ทีมงานตรวจ ไม่อนุมัติเอง', () => {
    expect(ok(to('', 'xxx-x-x3109-x'))).toMatchObject({ act: 'manual', transRef: '010092101507665143' });
    expect(ok({ transRef: '' })).toMatchObject({ act: 'manual', transRef: '' });
  });
  it('HTTP 200 แต่ data.success = false → ไม่อนุมัติ', () => {
    expect(judge(200, { success: true, data: { ...slip(), success: false } }, order, own).act).toBe('manual');
    expect(judge(400, { success: true, data: slip() }, order, own).act).toBe('manual');
  });
});

describe('สลิปไม่ผ่าน', () => {
  it.each([[1005, /รูปสลิปไม่ถูกต้อง/], [1006, /รูปสลิปไม่ถูกต้อง/], [1007, /ไม่พบ QR/], [1008, /ไม่ใช่สลิป/], [1011, /ไม่พบรายการโอน/]])('%s → บอกเหตุผล', (code, re) => {
    const v = fail(code);
    expect(v).toMatchObject({ act: 'reject', code });
    expect((v as { error: string }).error).toMatch(re);
  });
  it('1007 ที่ข้อความเป็น "หมดอายุ/ไม่มีรายการ" (ตัวอย่างในคู่มือ) = ไม่พบรายการโอน ไม่ใช่รูปไม่มี QR', () => {
    expect(fail(1007, 'QR Code หมดอายุ หรือ ไม่มีรายการอยู่จริง')).toMatchObject({ act: 'reject', code: 1011 });
    expect(fail(1007, 'รูปภาพไม่มี Qr code')).toMatchObject({ act: 'reject', code: 1007 });
  });
  it('1013 บอกยอดในสลิปและยอดที่ต้องโอน', () => {
    expect((fail(1013, 'x', slip({ amount: 100 })) as { error: string }).error).toContain('(100 บาท) ไม่ตรงกับค่าจอง 90 บาท');
    expect((fail(1013) as { error: string }).error).toContain('ยอดเงินในสลิป ไม่ตรงกับค่าจอง 90 บาท');
  });
  it('คนที่โอนจริงต้องไม่ถูกบอกให้โอนใหม่ และได้รหัสไว้แจ้งทีมงาน', () => {
    for (const v of [fail(1011), fail(1013, 'x', slip({ amount: 100 })), fail(1014, 'x', slip(to('086xxx7894')))]) {
      const { error } = v as { error: string };
      expect(error).toMatch(/อย่า(เพิ่ง)?โอนซ้ำ/);
      expect(error).toContain('แจ้งทีมงานที่หน้าขอความช่วยเหลือ รหัส HS12');
      expect(error).not.toMatch(/โอนใหม่/);
    }
    expect((reject(1012, 'HS12') as { error: string }).error).toContain('รหัส HS12');
  });
});

describe('1012 เคยตรวจแล้ว', () => {
  it('ข้อมูลถูกต้อง → ให้ดูฐานข้อมูลว่าเคยใช้จองไหม', () => {
    expect(fail(1012, 'สลิปซ้ำ', slip())).toEqual({ act: 'seen', transRef: '010092101507665143' });
    expect(fail(1012, 'สลิปซ้ำ')).toEqual({ act: 'seen', transRef: '' });
  });
  it('ยอดหรือผู้รับไม่ตรง → บอกเหตุผลจริง', () => {
    expect(fail(1012, 'สลิปซ้ำ', slip({ amount: 1 }))).toMatchObject({ act: 'reject', code: 1013 });
    expect(fail(1012, 'สลิปซ้ำ', slip(to('086xxx7894')))).toMatchObject({ act: 'reject', code: 1014 });
  });
});

describe('1014 ผู้รับไม่ตรงกับที่ผูกไว้ใน SlipOK', () => {
  it('เลขในสลิปเป็นพร้อมเพย์ของเว็บจริง = ผูกบัญชีใน SlipOK ผิด → ทีมงานตรวจ ไม่ปฏิเสธลูกค้า', () => {
    const v = fail(1014, 'บัญชีผู้รับไม่ตรงกับบัญชีหลักของร้าน', slip());
    expect(v).toMatchObject({ act: 'manual', code: 1014, transRef: '010092101507665143' });
    expect((v as { why: string }).why).toContain('แก้บัญชีรับเงินในหน้า SlipOK');
  });
  it('เป็นบัญชีคนอื่น หรือไม่มีข้อมูล → ไม่ผ่าน', () => {
    expect(fail(1014, 'x', slip(to('086xxx7894')))).toMatchObject({ act: 'reject', code: 1014, why: 'ผู้รับในสลิปไม่ใช่บัญชีของเว็บ: ผู้รับ ท 086xxx7894' });
    expect(fail(1014)).toMatchObject({ act: 'reject', code: 1014 });
  });
});

describe('ขัดข้องชั่วคราว → ตรวจซ้ำเองได้', () => {
  it('1010 รอตามเวลาที่ธนาคารบอก', () => {
    const late = { bankCode: '002', bankName: 'กรุงเทพ', delay: 8 };
    const text = 'เนื่องจากเป็นสลิปจากธนาคารกรุงเทพ กรุณารอการตรวจสอบสลิปหลังการโอนประมาณ 8 นาที';
    expect(fail(1010, text, late)).toEqual({ act: 'retry', code: 1010, minutes: 8, why: 'ธนาคารกรุงเทพส่งข้อมูลช้า' });
    expect(fail(1010, text)).toMatchObject({ act: 'retry', minutes: 8 });
    expect(fail(1010)).toMatchObject({ act: 'retry', minutes: 10 });
    expect(fail(1010, 'x', { delay: 9999 })).toMatchObject({ minutes: 60 });
    expect(fail(1010, 'x', { delay: 0.2 })).toMatchObject({ minutes: 1 });
  });
  it('1009 รอ 15 นาที · SlipOK ล่ม/ตอบไม่ใช่ JSON รอ 3 นาที', () => {
    expect(fail(1009)).toMatchObject({ act: 'retry', minutes: 15 });
    expect(judge(500, {}, order, own)).toMatchObject({ act: 'retry', minutes: 3 });
    expect(judge(502, null, order, own)).toMatchObject({ act: 'retry', minutes: 3 });
    expect(judge(429, { message: 'Too Many Requests' }, order, own)).toMatchObject({ act: 'retry', minutes: 3 });
    expect(judge(200, null, order, own)).toMatchObject({ act: 'retry', minutes: 3 });
  });
});

describe('ตั้งค่าหรือแพ็กเกจมีปัญหา → ทีมงานตรวจเอง พร้อมบอกว่าต้องแก้อะไร', () => {
  it.each([[1001, /SLIPOK_BRANCH_ID/], [1002, /SLIPOK_API_KEY/], [1003, /หมดอายุ/], [1004, /โควตา/], [1015, /แพ็กเกจ/]])('%s', (code, re) => {
    const v = fail(code, 'x', undefined, code === 1002 ? 401 : 400);
    expect(v).toMatchObject({ act: 'manual', code });
    expect((v as { why: string }).why).toMatch(re);
  });
  it('รหัสที่ไม่รู้จัก → ทีมงานตรวจ ไม่ปฏิเสธ ไม่อนุมัติ', () => {
    expect(fail(1000, 'กรุณาใส่ข้อมูล QR Code')).toMatchObject({ act: 'manual', why: 'SlipOK ตอบ 400 1000 กรุณาใส่ข้อมูล QR Code' });
    expect(fail(9999, 'ใหม่')).toMatchObject({ act: 'manual', code: 9999 });
    expect(judge(403, { message: 'Forbidden' }, order, own)).toMatchObject({ act: 'manual', code: null });
  });
});

describe('ตรวจการเชื่อมต่อ (quota)', () => {
  it('ใช้ได้ → จำนวนที่เหลือและวันหมดอายุ', () => {
    expect(quotaStatus(200, { success: true, data: { quota: 100, overQuota: 0, specialQuota: 5, endDate: '2026-12-31', specialEndDate: null } }))
      .toEqual({ state: 'ok', quota: 100, special: 5, over: 0, endDate: '2026-12-31' });
    expect(quotaStatus(200, { success: true, data: {} })).toEqual({ state: 'ok', quota: 0, special: 0, over: 0, endDate: null });
  });
  it('รหัสผิด / สาขาผิด / แพ็กเกจหมดอายุ → บอกว่าต้องแก้อะไร', () => {
    expect(quotaStatus(401, { code: 1002, message: 'Authorization Header ไม่ถูกต้อง' })).toMatchObject({ state: 'setup', code: 1002, why: expect.stringContaining('SLIPOK_API_KEY') });
    expect(quotaStatus(400, { code: 1001, message: 'x' })).toMatchObject({ state: 'setup', why: expect.stringContaining('SLIPOK_BRANCH_ID') });
    expect(quotaStatus(404, { message: 'Not found' })).toEqual({ state: 'setup', code: null, why: 'SlipOK ตอบ 404 Not found' });
  });
  it('SlipOK ล่ม', () => {
    expect(quotaStatus(503, null)).toMatchObject({ state: 'down' });
    expect(quotaStatus(200, null)).toMatchObject({ state: 'down' });
  });
});
