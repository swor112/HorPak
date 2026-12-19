'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText, type BlockedTerm } from '@/lib/db';
import { useT } from '@/components/site/LangProvider';

const KIND_L: Record<BlockedTerm['kind'], [string, string]> = { gambling: ['การพนัน', 'Gambling'], spam: ['สแปม', 'Spam'], other: ['อื่นๆ', 'Other'] };

/**
 * แอดมินจัดการคำต้องห้าม (ตาราง blocked_terms): เพิ่ม / เปิด-ปิด / ลบ
 * ไม่ต้องล้างแคช: ฐานข้อมูลตรวจคำตอนบันทึกข้อความใหม่ ไม่ได้กรองข้อมูลที่แสดงอยู่แล้ว
 */
export default function BlockedTerms({ items }: { items: BlockedTerm[] }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const [busy, setBusy] = useState<number | 'new' | null>(null);
  const [err, setErr] = useState('');
  const [term, setTerm] = useState('');
  const [kind, setKind] = useState<BlockedTerm['kind']>('gambling');

  // แปลง error ที่รู้สาเหตุเป็นวิธีแก้ (check = รูปแบบคำผิด, unique = มีคำนี้แล้ว)
  const msg = (e: { code?: string; message?: string }) =>
    e.code === '23514' ? t('ใช้ได้เฉพาะ a-z ตัวเลข อักษรไทย และเว้นวรรค (ยาว 3–60 ตัว)', 'Only a-z, digits, Thai letters and spaces are allowed (3–60 characters)')
      : e.code === '23505' ? t('มีคำนี้ในรายการแล้ว', 'This term is already on the list')
      : errText(e, lang);
  const done = (e: { code?: string; message?: string } | null) => {
    setBusy(null);
    if (e) { setErr(msg(e)); return false; }
    router.refresh();
    return true;
  };

  const add = async () => {
    const v = term.trim();
    if (!v) return setErr(t('พิมพ์คำที่ต้องการบล็อกก่อน', 'Type a term to block first'));
    setBusy('new'); setErr('');
    const { error } = await sb.from('blocked_terms').insert({ term: v, kind });
    if (done(error)) setTerm('');
  };
  const toggle = async (b: BlockedTerm) => {
    setBusy(b.id); setErr('');
    const { error } = await sb.from('blocked_terms').update({ active: !b.active }).eq('id', b.id);
    done(error);
  };
  const del = async (b: BlockedTerm) => {
    if (!window.confirm(t(`ลบคำ "${b.term}"? (ถ้าแค่จับผิด ให้กดปิดใช้แทนได้)`, `Delete "${b.term}"? (If it only causes false matches, you can turn it off instead)`))) return;
    setBusy(b.id); setErr('');
    const { error } = await sb.from('blocked_terms').delete().eq('id', b.id);
    done(error);
  };

  return (
    <div>
      <p className="note" style={{ marginTop: -6 }}>
        {t('ข้อความที่มีคำเหล่านี้ (ชื่อหอ รายละเอียด รีวิว คำตอบรีวิว ฯลฯ) จะบันทึกไม่ได้ · ระบบจับแบบเว้นวรรค/ตัวเต็มความกว้างให้เอง · มีผลกับข้อความที่บันทึกใหม่เท่านั้น ข้อความเดิมไม่ถูกซ่อน',
          'Text containing these terms (dorm names, details, reviews, replies, etc.) cannot be saved. Spaced-out and full-width spellings are caught automatically. Applies to new saves only; existing text is not hidden.')}
      </p>
      <div className="box" style={{ marginTop: 8 }}><h3>{t('เพิ่มคำใหม่', 'Add a term')}</h3>
        <div className="grid2">
          <div><label htmlFor="btT">{t('คำ', 'Term')}</label>
            <input id="btT" maxLength={60} value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('เช่น ufabet หรือ สล็อต', 'e.g. ufabet or สล็อต')}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }} /></div>
          <div><label htmlFor="btK">{t('ประเภท', 'Type')}</label>
            <select id="btK" value={kind} onChange={(e) => setKind(e.target.value as BlockedTerm['kind'])}>
              {Object.entries(KIND_L).map(([k, l]) => <option key={k} value={k}>{lang === 'en' ? l[1] : l[0]}</option>)}
            </select></div>
        </div>
        <div className="note">{t('ไม่ใส่คำกว้างๆ ที่ประกาศหอใช้ปกติ (เช่น "หวย" "slot" เดี่ยวๆ) เพราะจะบันทึกประกาศจริงไม่ได้', 'Avoid broad words that normal dorm listings use (e.g. "slot" alone), or real listings will be blocked.')}</div>
        <button type="button" className="btn" style={{ marginTop: 10 }} disabled={busy !== null} onClick={add}>{busy === 'new' ? t('กำลังเพิ่ม...', 'Adding...') : t('เพิ่มคำ', 'Add term')}</button>
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      {items.length === 0 ? <p className="note">{t('ยังไม่มีคำต้องห้าม', 'No blocked terms yet')}</p> : (
        <table className="rooms-t amen-admin" style={{ marginTop: 12 }}><thead><tr><th>{t('คำ', 'Term')}</th><th>{t('ประเภท', 'Type')}</th><th>{t('สถานะ', 'Status')}</th><th><span className="sr-only">{t('จัดการ', 'Actions')}</span></th></tr></thead>
          <tbody>
            {items.map((b) => (
              <tr key={b.id}>
                <td><b>{b.term}</b></td>
                <td><span className="note">{lang === 'en' ? KIND_L[b.kind][1] : KIND_L[b.kind][0]}</span></td>
                <td><button type="button" className={`pill ${b.active ? 'ok' : 'red'}`} style={{ border: 0, cursor: 'pointer' }} disabled={busy !== null}
                  aria-label={b.active ? t(`ปิดใช้คำ ${b.term}`, `Turn off ${b.term}`) : t(`เปิดใช้คำ ${b.term}`, `Turn on ${b.term}`)}
                  onClick={() => toggle(b)}>{b.active ? t('ใช้อยู่', 'On') : t('ปิดใช้', 'Off')}</button></td>
                <td><button type="button" className="btn sec" style={{ padding: '6px 12px', minHeight: 36 }} disabled={busy !== null}
                  aria-label={t(`ลบคำ ${b.term}`, `Delete ${b.term}`)} onClick={() => del(b)}>{t('ลบ', 'Delete')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
