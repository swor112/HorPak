'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshServices } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import { cleanRoomPhotos } from '@/lib/image';
import { MAX_WORK_PHOTOS } from '@/lib/services';
import PartnerPhotos from './PartnerPhotos';
import { useT } from './LangProvider';

type Slot = 'shop' | 'work';

/**
 * ดู เพิ่ม เปลี่ยน และเอารูปพาร์ทเนอร์ออก · มีผลที่หน้าเว็บทันที
 * folder = uid เจ้าของร้าน (ไฟล์ต้องอยู่ในโฟลเดอร์เจ้าของ ฐานข้อมูลตรวจซ้ำ) · admin = แก้ให้ในฐานะแอดมิน
 */
export default function PartnerPhotoEdit({ id, name, shop, work, folder, admin }: { id: number; name: string; shop: string | null; work: string[] | null; folder: string; admin?: boolean }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const left = MAX_WORK_PHOTOS - (work?.length ?? 0);

  /** ลบไฟล์ที่ไม่ได้ใช้แล้ว · คืน false ถ้าไฟล์ยังค้าง */
  const drop = async (path: string) => {
    const { data, error } = await sb.storage.from('room-photos').remove([path]);
    return !error && !!data?.length;
  };
  const leftover = () => setErr(t('เอารูปออกจากหน้าเว็บแล้ว แต่ลบไฟล์ไม่สำเร็จ แจ้งผู้ดูแลระบบ', 'The photo is off the site, but its file could not be deleted. Please tell our team.'));
  const done = async () => { await refreshServices().catch(() => {}); router.refresh(); };

  const add = async (slot: Slot, list: File[]) => {
    if (!list.length) return;
    const max = slot === 'shop' ? 1 : left;
    setBusy(true); setErr('');
    let added = 0;
    try {
      const at = Date.now();
      for (const [i, file] of (await cleanRoomPhotos(list.slice(0, max), lang)).entries()) {
        const path = `${folder}/partner-${at}-${i}.jpg`;
        const up = await sb.storage.from('room-photos').upload(path, file, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        const { data: old, error } = await sb.rpc('add_partner_photo', { p_id: id, p_slot: slot, p_path: path });
        if (error) { await drop(path); throw error; }
        added++;
        if (old && !await drop(old as string)) leftover();
      }
      if (list.length > max) setErr(t(`ใส่ได้ไม่เกิน ${MAX_WORK_PHOTOS} รูป ใช้เฉพาะรูปแรกๆ ที่เลือก`, `Up to ${MAX_WORK_PHOTOS} photos; only the first ones were added`));
    } catch (e) { setErr(errText(e, lang)); }
    if (added) await done();
    setBusy(false);
  };
  const remove = async (path: string) => {
    if (!window.confirm(t('เอารูปนี้ออกถาวร?', 'Remove this photo for good?'))) return;
    setBusy(true); setErr('');
    const { error } = await sb.rpc(admin ? 'admin_remove_partner_photo' : 'remove_my_partner_photo', { p_id: id, p_path: path });
    if (error) setErr(errText(error, lang));
    else {
      if (!await drop(path)) leftover();
      await done();
    }
    setBusy(false);
  };
  const pick = (slot: Slot, label: string) => (
    <label className={`btn sec pp-add${busy ? ' off' : ''}`}>{label}
      <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" multiple={slot === 'work'} disabled={busy}
        onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; add(slot, l); }} />
    </label>
  );

  return (
    <div>
      {shop || work?.length ? <PartnerPhotos name={name} shop={shop} work={work} busy={busy} onRemove={remove} /> : <p className="note">{t('ยังไม่มีรูป', 'No photos yet')}</p>}
      <div className="pp-adds">
        {pick('shop', shop ? t('เปลี่ยนรูปหน้าร้าน', 'Replace storefront photo') : t('+ เพิ่มรูปหน้าร้าน', '+ Add storefront photo'))}
        {left > 0 && pick('work', t(`+ เพิ่มรูปผลงาน (ได้อีก ${left})`, `+ Add work photos (${left} left)`))}
      </div>
      <p className="note" role="status">{busy ? t('กำลังบันทึก...', 'Saving...')
        : t('เปลี่ยนแล้วมีผลทันที · ห้ามใส่รูปบัตรประชาชน ใบหน้าลูกค้า เบอร์โทร หรือ QR', 'Changes apply right away. No ID cards, customer faces, phone numbers or QR codes.')}</p>
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  );
}
