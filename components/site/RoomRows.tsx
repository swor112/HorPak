'use client';

import { MAXLEN } from '@/lib/amenities';
import { ContactWarn } from './PostFields';
import { useT } from './LangProvider';
import { tr, type Lang } from '@/lib/i18n';

export type RoomIn = {
  id?: number; locked?: boolean;
  room_no: string; floor: string; is_air: boolean; month_price: string; term_price: string; deposit: string; ask_price: string;
  /** จำนวนห้องนอน (บ้านเช่าเท่านั้น) '' = ยังไม่เลือก */
  bedrooms: string;
};
export const blankRoom = (): RoomIn => ({ room_no: '', floor: '1', is_air: true, month_price: '', term_price: '', deposit: '', ask_price: '', bedrooms: '' });
const num = (s: string) => (s.trim() === '' ? null : Number(s));

/** แปลงแถวห้องในฟอร์มเป็นแถวในตาราง rooms · bedrooms ส่งเฉพาะบ้านเช่า ประเภทอื่นเป็น null */
export const roomToRow = (r: RoomIn, rs: boolean, house = false) => ({
  room_no: r.room_no.trim(), floor: Number(r.floor), is_air: r.is_air,
  month_price: Number(r.month_price), term_price: rs ? null : num(r.term_price) || null, deposit: Number(r.deposit),
  ask_price: rs ? num(r.ask_price) : null,
  bedrooms: house ? num(r.bedrooms) : null,
});

/** ตรวจช่องบังคับของห้อง คืนรายการที่ขาด */
export const roomsMissing = (rooms: RoomIn[], rs: boolean, lang: Lang = 'th', house = false) => {
  const t = tr(lang);
  const miss: string[] = [];
  rooms.forEach((r, i) => {
    if (!r.room_no.trim() || !r.month_price || r.deposit === '') miss.push(t(`ห้องที่ ${i + 1} (เลขห้อง/ค่าห้อง/ค่าประกัน)`, `room ${i + 1} (number/rent/deposit)`));
    if (rs && !(Number(r.ask_price) > 0)) miss.push(t('มูลค่าสัญญา / ราคาขายต่อ', 'lease price'));
    if (house && !(Number(r.deposit) > 0)) miss.push(t(`หลังที่ ${i + 1} (เงินประกันต้องมากกว่า 0 เพราะค่าจองคิดจากเงินประกัน)`, `house ${i + 1} (deposit must be above 0: the booking fee is based on it)`));
    if (!rs && !house && !(Number(r.deposit) > 0)) miss.push(t(`ห้องที่ ${i + 1} (ค่าประกันต้องมากกว่า 0 เพราะค่าจองคิดจากค่าประกัน)`, `room ${i + 1} (deposit must be above 0: the booking fee is based on it)`));
    if (house && !(Number(r.bedrooms) >= 1)) miss.push(t(`หลังที่ ${i + 1} (จำนวนห้องนอน)`, `house ${i + 1} (bedrooms)`));
  });
  if (new Set(rooms.map((r) => r.room_no.trim())).size !== rooms.length) miss.push(t('เลขห้องห้ามซ้ำ', 'unique room numbers'));
  return miss;
};

/** แถวกรอกข้อมูลห้อง · ห้องที่มีผู้สนใจอยู่ (locked) แก้ราคาไม่ได้ */
export default function RoomRows({ rooms, onChange, rs, house = false }: { rooms: RoomIn[]; onChange: (r: RoomIn[]) => void; rs: boolean; house?: boolean }) {
  const { t } = useT();
  const setRoom = (i: number, k: keyof RoomIn, v: string | boolean) => onChange(rooms.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <>
      {rooms.map((r, i) => (
        <div key={r.id ?? `new-${i}`}>
          <div className={house ? 'roomrow hs' : 'roomrow'}>
            <div><label>{house ? t('บ้านเลขที่/ชื่อหลัง', 'House no.') : t('เลขห้อง', 'Room no.')} <em>*</em></label><input maxLength={MAXLEN.room_no} value={r.room_no} disabled={!!r.id} onChange={(e) => setRoom(i, 'room_no', e.target.value)} placeholder={t('เช่น 204', 'e.g. 204')} /></div>
            <div><label>{house ? t('จำนวนชั้น', 'Storeys') : t('ชั้น', 'Floor')}</label><select value={r.floor} onChange={(e) => setRoom(i, 'floor', e.target.value)}>{Array.from({ length: 10 }, (_, k) => <option key={k + 1}>{k + 1}</option>)}</select></div>
            <div><label>{t('ประเภท', 'Type')}</label><select value={r.is_air ? 'air' : 'fan'} onChange={(e) => setRoom(i, 'is_air', e.target.value === 'air')}><option value="air">{t('แอร์', 'Air-con')}</option><option value="fan">{t('พัดลม', 'Fan')}</option></select></div>
            {house && <div><label>{t('จำนวนห้องนอน', 'Bedrooms')} <em>*</em></label><select value={r.bedrooms} onChange={(e) => setRoom(i, 'bedrooms', e.target.value)}><option value="">{t('เลือก', 'Select')}</option>{Array.from({ length: 20 }, (_, k) => <option key={k + 1} value={k + 1}>{k + 1}</option>)}</select></div>}
            <div><label>{house ? t('ค่าเช่า/เดือน', 'Rent/month') : t('ค่าห้อง/เดือน', 'Rent/month')} <em>*</em></label><input type="number" inputMode="numeric" min={1} max={1000000} disabled={r.locked} value={r.month_price} onChange={(e) => setRoom(i, 'month_price', e.target.value)} /></div>
            <div><label>{rs ? t('เงินประกันที่ได้ต่อ', 'Deposit passed on') : t('ค่าประกัน', 'Deposit')} <em>*</em></label><input type="number" inputMode="numeric" min={0} max={1000000} disabled={r.locked} value={r.deposit} onChange={(e) => setRoom(i, 'deposit', e.target.value)} /></div>
            {rs
              ? <div><label>{t('มูลค่าสัญญา / ราคาขายต่อ', 'Lease price')} <em>*</em></label><input type="number" inputMode="numeric" min={1} max={1000000} disabled={r.locked} value={r.ask_price} onChange={(e) => setRoom(i, 'ask_price', e.target.value)} /></div>
              : <div><label>{t('ค่าห้อง/เทอม', 'Rent/term')}</label><input type="number" inputMode="numeric" min={0} max={10000000} disabled={r.locked} value={r.term_price} onChange={(e) => setRoom(i, 'term_price', e.target.value)} placeholder={t('ถ้ามี', 'optional')} /></div>}
            {!rs && !r.id && rooms.length > 1 ? <button type="button" className="btn sec" onClick={() => onChange(rooms.filter((_, j) => j !== i))}>{t('ลบ', 'Remove')}</button> : <span />}
          </div>
          {r.locked && <div className="note">{t('ห้องนี้มีผู้จองอยู่ เลยแก้ราคาไม่ได้ชั่วคราว (ค่าจองคิดจากราคานี้)', 'This room has a booking, so its price is locked for now (the booking fee is based on it)')}</div>}
          {!r.id && <ContactWarn text={r.room_no} />}
        </div>
      ))}
      {!rs && <button type="button" className="btn sec" style={{ marginTop: 10 }}
        onClick={() => onChange([...rooms, { ...blankRoom(), floor: rooms[rooms.length - 1]?.floor ?? '1', is_air: rooms[rooms.length - 1]?.is_air ?? true, bedrooms: rooms[rooms.length - 1]?.bedrooms ?? '' }])}>{house ? t('+ เพิ่มหลัง', '+ Add house') : t('+ เพิ่มห้อง', '+ Add room')}</button>}
    </>
  );
}
