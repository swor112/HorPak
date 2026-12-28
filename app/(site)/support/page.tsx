'use client';

import { useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Disputes from './Disputes';
import { createClient } from '@/lib/supabase/client';
import { currentUser } from '@/lib/supabase/current-user';
import { errText, must } from '@/lib/db';
import { fmtTimeL } from '@/lib/i18n';
import { SUPPORT_MAX, msgText, sendErrText, sendSupport, supportThread, type SupportMsg } from '@/lib/support';
import ChatPhoto, { PhotoPicker, PhotoPreview } from '@/components/site/ChatPhoto';
import { useT } from '@/components/site/LangProvider';
import { Loading, useFirstLoad } from '@/components/site/FirstLoad';
import { CONTACT_EMAIL } from '@/lib/config';

/** ขอความช่วยเหลือ: แชทกับแอดมิน · บัญชีที่ถูกระงับก็ใช้ได้ */
function SupportInner() {
  const router = useRouter();
  const params = useSearchParams();
  const payParam = Number(params.get('pay')) || null;
  // มาจากปุ่ม "ขอค่าเสียเวลา" ในประกาศของฉัน: ร่างข้อความพร้อมรหัสการจองไว้ให้ ผู้ใช้กดส่งเอง
  const claim = (params.get('nocontact') ?? '').replace(/[^\w-]/g, '').slice(0, 30);
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const [uid, setUid] = useState<string | null>(null);
  const [banned, setBanned] = useState<{ reason: string | null } | null>(null);
  const [msgs, setMsgs] = useState<SupportMsg[]>([]);
  const [text, setText] = useState(() => (claim ? t(
    `ขอรับค่าเสียเวลา ติดต่อลูกค้าไม่ได้\nรหัสการจอง: ${claim}\nวันเวลาที่โทร/ทัก LINE: \nพร้อมเพย์หรือเลขบัญชีรับเงิน (ชื่อบัญชี): `,
    `Claim: could not reach the booker\nBooking code: ${claim}\nWhen I called/messaged: \nPromptPay or bank account (name): `) : ''));
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);

  const load = async (id: string) => {
    setMsgs(await supportThread(sb, id));
    setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 50);
  };

  const first = useFirstLoad(async () => {
    const user = await currentUser(sb);
    // จำลิงก์เดิมไว้ (?pay= / ?nocontact=) เข้าสู่ระบบแล้วกลับมาที่เรื่องเดิม
    if (!user) return router.replace(`/login?next=${encodeURIComponent(`/support${location.search}${location.hash}`)}`);
    const p = must(await sb.from('profiles').select('banned_at,ban_reason').eq('id', user.id).single());
    if (p?.banned_at) setBanned({ reason: p.ban_reason });
    await load(user.id);
    setUid(user.id);
  }, []);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!text.trim() && !photo) || !uid || busy) return;
    setBusy(true); setErr('');
    try { await sendSupport(sb, uid, text, photo, lang); } catch (e2) { return setErr(sendErrText(e2, lang)); } finally { setBusy(false); }
    setText(''); setPhoto(null);
    await load(uid).catch((e2) => setErr(errText(e2, lang)));
  };

  if (!uid) return <Loading {...first} />;
  return (
    <div className="wrap form">
      <h1>{t('ติดต่อทีมงาน', 'Contact us')}</h1>
      <p className="note" style={{ marginBottom: 12 }}>{t('เรื่องจ่ายเงิน ขอเงินคืน เจอประกาศปลอม หรือบัญชีโดนระงับ พิมพ์บอกได้เลย ทีมงานตอบภายใน 24 ชม.', 'Payments, refunds, fake listings or a suspended account: just write to us. We reply within 24 hours.')}<br />{t('หรือส่งอีเมลถึงทีมงาน', 'Or email our team at')} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      {banned && <div className="alert red"><b>{t('บัญชีถูกระงับ', 'Account suspended')}</b> ({banned.reason})<br />{t('ถ้าคิดว่าเข้าใจผิด เล่าให้ทีมงานฟังตรงนี้ได้', 'If you think this is a mistake, tell us here.')}</div>}
      <Disputes uid={uid} preselect={payParam} />
      <div className="box" id="msg">
        <h2>{t('ข้อความ', 'Messages')}</h2>
        <div className="chat">
          {msgs.length === 0 && <p className="note">{t('ยังไม่มีข้อความ', 'No messages yet')}</p>}
          {msgs.length === SUPPORT_MAX && <p className="note">{t(`แสดง ${SUPPORT_MAX} ข้อความล่าสุด`, `Showing the latest ${SUPPORT_MAX} messages`)}</p>}
          {msgs.map((m) => (
            <div key={m.id} className={`bubble ${m.from_admin ? 'them' : 'me'}`}>
              {m.from_admin && <b style={{ fontSize: 13 }}>{t('ทีมงาน', 'Our team')}</b>}
              {m.image_path && <ChatPhoto path={m.image_path} />}
              {msgText(m) && <div>{msgText(m)}</div>}
              {m.image_purged_at && <div><i>{t('รูปถูกลบตามกำหนด 180 วัน', 'Photo deleted after 180 days')}</i></div>}
              <small>{fmtTimeL(lang, m.created_at)}</small>
            </div>
          ))}
          <div ref={end} />
        </div>
        <form onSubmit={send} style={{ marginTop: 12 }}>
          <label htmlFor="sbody">{t('ข้อความ', 'Message')}</label>
          <textarea id="sbody" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('พิมพ์ข้อความ', 'Type a message')} />
          <div className="note" style={{ textAlign: 'right', margin: '2px 0 0' }}>{text.length}/2,000</div>
          {photo && <PhotoPreview photo={photo} disabled={busy} onRemove={() => setPhoto(null)} />}
          {err && <div className="err">{err}</div>}
          <div className="chat-send">
            {/* บัญชีที่ถูกระงับอัปโหลดไฟล์ไม่ได้ ส่งได้เฉพาะข้อความ */}
            {!banned && <PhotoPicker photo={photo} disabled={busy} onChange={(f) => { setPhoto(f); setErr(''); }} />}
            <button className="btn" disabled={busy || (!text.trim() && !photo)}>{busy ? t('กำลังส่ง...', 'Sending...') : t('ส่ง', 'Send')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SupportPage() {
  return <Suspense><SupportInner /></Suspense>;
}
