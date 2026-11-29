/** สิ่งอำนวยความสะดวก (ต้องตรงกับรายการที่ฐานข้อมูลอนุญาตใน posts_amenities_ok) */
export const AMENITIES = [
  { key: 'wifi', label: 'Wi-Fi', icon: '📶' },
  { key: 'car_park', label: 'ที่จอดรถยนต์', icon: '🅿️' },
  { key: 'moto_park', label: 'ที่จอดมอเตอร์ไซค์', icon: '🛵' },
  { key: 'laundry', label: 'เครื่องซักผ้าหยอดเหรียญ', icon: '🧺' },
  { key: 'cctv', label: 'กล้องวงจรปิด', icon: '📹' },
  { key: 'keycard', label: 'คีย์การ์ด', icon: '🔑' },
  { key: 'water_heater', label: 'เครื่องทำน้ำอุ่น', icon: '🚿' },
  { key: 'furniture', label: 'เฟอร์นิเจอร์ครบ', icon: '🛏️' },
  { key: 'fridge', label: 'ตู้เย็น', icon: '❄️' },
  { key: 'pets', label: 'เลี้ยงสัตว์ได้', icon: '🐶' },
  { key: 'no_curfew', label: 'ไม่มีเวลาปิดหอ', icon: '🚪' },
] as const;
export type AmenityKey = (typeof AMENITIES)[number]['key'];

export const GENDERS = { mixed: 'หอรวม', female: 'หอหญิงล้วน', male: 'หอชายล้วน' } as const;
export type Gender = keyof typeof GENDERS;

/** ความยาวสูงสุดของแต่ละช่อง (ตรงกับ constraint ในฐานข้อมูล) */
export const MAXLEN = {
  dorm_name: 120, distance_text: 120, perk: 120, description: 2500, map_url: 500,
  room_no: 20, nickname: 40, phone: 20, line_id: 50, full_name: 120, review: 1000,
} as const;

/** ลิงก์แผนที่ต้องเป็น Google Maps (ตรงกับ posts_map_url_google) */
export const isGoogleMapsUrl = (u: string) =>
  /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.(com|co\.th)\/maps|maps\.google\.(com|co\.th))(\/|\?|$)/i.test(u);
