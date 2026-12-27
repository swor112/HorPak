/**
 * ชื่อไทยของทุกคำสั่งในประวัติแอดมิน (admin_log.action)
 * เพิ่มคำสั่งใหม่ในฐานข้อมูลแล้วต้องเพิ่มที่นี่ด้วย · tests/admin-log.test.ts เทียบกับ migration ให้
 */
export const ADMIN_ACTIONS: Record<string, string> = {
  // ตัวตน การเงิน ข้อพิพาท
  verify_approve: 'อนุมัติตัวตน', verify_reject: 'ไม่อนุมัติตัวตน', verify_file_delete: 'ลบไฟล์ยืนยันตัวตน',
  payment_approve: 'อนุมัติสลิป', payment_reject: 'ไม่อนุมัติสลิป', test_skip_payment: 'ข้ามการชำระ (บัญชีทดสอบ)',
  dispute_investigating: 'รับเรื่องข้อพิพาท', dispute_refunded: 'คืนเงิน', dispute_closed: 'ปิดข้อพิพาท',
  // ประกาศ
  post_hide: 'ซ่อนประกาศ', post_unhide: 'เปิดประกาศคืน', post_delete: 'ลบประกาศ',
  report_actioned: 'ซ่อนประกาศจากรายงาน', report_dismissed: 'ยกเลิกรายงาน',
  direct_posts_update: 'แก้ประกาศของผู้ใช้',
  direct_rooms_update: 'แก้ห้องของผู้ใช้', direct_rooms_insert: 'เพิ่มห้องให้ประกาศของผู้ใช้', direct_rooms_delete: 'ลบห้องของผู้ใช้',
  direct_post_photos_insert: 'เพิ่มรูปในประกาศของผู้ใช้', direct_post_photos_delete: 'ลบรูปในประกาศของผู้ใช้',
  // รีวิว
  review_hide: 'ซ่อนรีวิว', review_unhide: 'เปิดรีวิวคืน', review_reply_clear: 'ลบคำตอบรีวิว',
  review_report_actioned: 'ซ่อนรีวิวจากรายงาน', review_report_dismissed: 'ยกเลิกรายงานรีวิว',
  // ผู้ใช้
  user_ban: 'ระงับบัญชี', user_unban: 'ยกเลิกระงับ', role_grant_admin: 'ตั้งเป็นแอดมิน', role_revoke_admin: 'ถอดสิทธิ์แอดมิน',
  support_reply: 'ตอบข้อความช่วยเหลือ', notify_send: 'ส่งแจ้งเตือนกระดิ่ง', notify_delete: 'ลบแจ้งเตือนกระดิ่ง',
  line_broadcast: 'ส่ง LINE ถึงคนลงประกาศ (แบบเก่า)',
  // บริการเสริม
  partner_signup_config: 'ตั้งค่ารับสมัครพาร์ทเนอร์',
  service_category_save: 'บันทึกหมวดบริการเสริม', service_category_delete: 'ลบหมวดบริการเสริม',
  service_partner_approve: 'อนุมัติพาร์ทเนอร์', service_partner_reject: 'ไม่อนุมัติพาร์ทเนอร์',
  service_partner_hide: 'ซ่อนพาร์ทเนอร์', service_partner_show: 'เปิดแสดงพาร์ทเนอร์',
  service_partner_save: 'บันทึกข้อมูลพาร์ทเนอร์', service_partner_delete: 'ลบพาร์ทเนอร์',
  service_partner_edit: 'แก้ข้อมูลพาร์ทเนอร์', service_partner_price: 'แก้ราคาพาร์ทเนอร์', service_partner_photo_add: 'เพิ่มรูปพาร์ทเนอร์', service_partner_photo_remove: 'เอารูปพาร์ทเนอร์ออก',
  // ตั้งค่าเว็บ
  settings_update: 'แก้ตั้งค่าระบบ', theme_update: 'แก้หน้าตาเว็บ', page_update: 'แก้หน้านโยบาย/เงื่อนไข',
  amenity_save: 'บันทึกสิ่งอำนวยความสะดวก', amenity_delete: 'ลบสิ่งอำนวยความสะดวก',
  direct_blocked_terms_insert: 'เพิ่มคำต้องห้าม', direct_blocked_terms_update: 'แก้คำต้องห้าม', direct_blocked_terms_delete: 'ลบคำต้องห้าม',
  // ข้อมูลส่วนบุคคล
  pdpa_export: 'เปิดดู/ส่งออกข้อมูลผู้ใช้', pdpa_delete: 'ลบข้อมูลผู้ใช้', pdpa_purge: 'ระบบลบไฟล์ครบกำหนด',
};
