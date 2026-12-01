export type Amenity = { key: string; label: string; active?: boolean; sort?: number };

/** รายการเริ่มต้น (fallback) · เว็บจริงอ่านจากตาราง amenities ที่แอดมินแก้ได้ ใช้อันนี้เฉพาะตอนตารางว่าง/โหลดไม่ได้ */
export const AMENITIES: readonly Amenity[] = [
  { key: 'wifi', label: 'Wi-Fi' },
  { key: 'car_park', label: 'ที่จอดรถยนต์' },
  { key: 'moto_park', label: 'ที่จอดมอเตอร์ไซค์' },
  { key: 'laundry', label: 'เครื่องซักผ้าหยอดเหรียญ' },
  { key: 'cctv', label: 'กล้องวงจรปิด' },
  { key: 'keycard', label: 'คีย์การ์ด' },
  { key: 'water_heater', label: 'เครื่องทำน้ำอุ่น' },
  { key: 'furniture', label: 'เฟอร์นิเจอร์ครบ' },
  { key: 'fridge', label: 'ตู้เย็น' },
  { key: 'pets', label: 'เลี้ยงสัตว์ได้' },
  { key: 'no_curfew', label: 'ไม่มีเวลาปิดหอ' },
] as const;
export type AmenityKey = string;
/** map key→label สำหรับแสดงป้าย (รวม fallback) */
export const amenityLabel = (labels: Record<string, string>, key: string) =>
  labels[key] ?? AMENITIES.find((a) => a.key === key)?.label ?? key;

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
