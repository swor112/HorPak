'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Icon from '@/components/site/Icon';
import { createClient } from '@/lib/supabase/client';
import { currentUser } from '@/lib/supabase/current-user';
import { errText } from '@/lib/db';
import { fmtTimeL } from '@/lib/i18n';
import { msgText, sendErrText, sendSupport, supportThread, type SupportMsg } from '@/lib/support';
import ChatPhoto, { PhotoPicker, PhotoPreview } from '@/components/site/ChatPhoto';
import { useT } from '@/components/site/LangProvider';
import { isSendEnter, useCoarsePointer } from '@/components/site/chat-input';

const SEEN_KEY = 'sw_seen';
const POLL_MS = 5_000;
const DOT_MS = 30_000;

/* localStorage อาจใช้ไม่ได้ (โหมดส่วนตัวบางเบราว์เซอร์) จึงห่อ try ไว้
   เก็บเป็น {uid, at} และเชื่อเฉพาะของบัญชีตัวเอง · เครื่องสาธารณะ บัญชี B จะไม่พลาดจุดแดงเพราะค่าของ A */
const readSeen = (uid: string) => {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null') as { uid?: unknown; at?: unknown } | null;
    return v && v.uid === uid && typeof v.at === 'string' ? v.at : null;
  } catch { return null; }
};
const writeSeen = (uid: string, at: string) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify({ uid, at })); } catch { /* ไม่เป็นไร แค่จุดแดงไม่จำ */ } };
const clearSeen = () => { try { localStorage.removeItem(SEEN_KEY); } catch { /* ไม่เป็นไร */ } };
const isNewer = (a: string, b: string | null) => !b || new Date(a).getTime() > new Date(b).getTime();

/** ปุ่มแชทลอยมุมขวาล่าง: คุยกับทีมงานผ่าน support_messages ชุดเดียวกับหน้า /support */
export default function SupportWidget() {
  const pathname = usePathname() || '/';
  // ซ่อนที่ /login ด้วย: กดล็อกอินจากหน้า login จะทำให้ next เดิมหาย
  const hidden = /^\/(support|admin|login)(\/|$)/.test(pathname);
  const qs = useSearchParams()?.toString();
  const here = qs ? `${pathname}?${qs}` : pathname;
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  // undefined = ยังเช็กไม่เสร็จ, null = ยังไม่ล็อกอิน
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  // ผูกกับเจ้าของบัญชี: เปลี่ยนบัญชีแล้วไม่โชว์ของบัญชีเก่าแม้แต่ render เดียว
  const [unreadFor, setUnreadFor] = useState<string | null>(null);
  const [box, setBox] = useState<{ owner: string; rows: SupportMsg[] } | null>(null);
  const coarse = useCoarsePointer();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const fab = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const loginBtn = useRef<HTMLAnchorElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const uidRef = useRef(uid);
  uidRef.current = uid;
  const openRef = useRef(open);
  openRef.current = open;
  const wasOpen = useRef(false);
  const shownId = useRef(-1);

  /* สถานะล็อกอิน: เช็กครั้งแรก + ฟังการเข้า/ออกจากระบบ */
  useEffect(() => {
    let alive = true;
    // เน็ตหลุด = ยังไม่รู้ว่าล็อกอินอยู่ไหม ใช้ค่าจาก onAuthStateChange แทน (ไม่ขึ้นว่าต้องเข้าสู่ระบบ)
    currentUser(sb).then((user) => { if (alive) setUid(user?.id ?? null); }, () => {});
    const { data: { subscription } } = sb.auth.onAuthStateChange((_e, session) => {
      setUid(session?.user?.id ?? null);
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [sb]);

  const msgs = uid && box?.owner === uid ? box.rows : null;
  const unread = !!uid && unreadFor === uid;

  /* เปลี่ยนบัญชี/ออกจากระบบ → ล้างข้อความของบัญชีเดิม · ออกจากระบบ → ลบค่า "เห็นแล้ว" */
  useEffect(() => {
    setBox(null); setUnreadFor(null); setErr(''); setLoadErr(''); setPhoto(null); shownId.current = -1;
    if (uid === null) clearSeen();
  }, [uid]);

  /* จุดแดง: ดึงแค่ข้อความทีมงานล่าสุด 1 แถว ไม่ดึงประวัติจนกว่าจะเปิดกล่อง
     อยู่ใน layout ไม่ remount → เช็กซ้ำทุก 30 วิ (แท็บมองเห็น) ตอนกลับมาที่แท็บ และตอนเปลี่ยนหน้า */
  useEffect(() => {
    if (!uid || hidden) return;
    let alive = true;
    const check = () => {
      if (openRef.current) return;
      sb.from('support_messages').select('created_at').eq('user_id', uid).eq('from_admin', true)
        .order('created_at', { ascending: false }).limit(1)
        .then(({ data }) => {
          const last = data?.[0]?.created_at as string | undefined;
          if (alive && uidRef.current === uid && last && !openRef.current && isNewer(last, readSeen(uid))) setUnreadFor(uid);
        });
    };
    check();
    const tick = setInterval(() => { if (document.visibilityState === 'visible') check(); }, DOT_MS);
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; clearInterval(tick); document.removeEventListener('visibilitychange', onVis); };
  }, [sb, uid, pathname, hidden]);

  const load = useCallback(async () => {
    const id = uidRef.current;
    if (!id) return;
    let rows: SupportMsg[];
    try { rows = await supportThread(sb, id); } catch (e) {
      if (uidRef.current === id) setLoadErr(errText(e, lang)); // รอบถัดไป (ทุก 5 วิ) ลองให้เอง
      return;
    }
    if (uidRef.current !== id) return; // เปลี่ยนบัญชีระหว่างรอ ทิ้งผลเก่า
    setLoadErr('');
    setBox({ owner: id, rows });
    // เปิดกล่องอยู่ = ถือว่าเห็นข้อความทีมงานแล้ว
    const lastAdmin = [...rows].reverse().find((m) => m.from_admin)?.created_at;
    if (openRef.current && lastAdmin && isNewer(lastAdmin, readSeen(id))) writeSeen(id, lastAdmin);
    if (openRef.current) setUnreadFor(null);
    // เลื่อนลงล่างเฉพาะตอนมีข้อความเพิ่ม ไม่กระชากจอตอนผู้ใช้เลื่อนอ่านย้อนหลัง
    const newest = rows[rows.length - 1]?.id ?? 0;
    if (newest !== shownId.current) {
      shownId.current = newest;
      requestAnimationFrame(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; });
    }
  }, [sb, lang]);

  /* เปิดกล่อง: โหลดข้อความ + รีเฟรชทุก 5 วิ เฉพาะตอนแท็บมองเห็น */
  useEffect(() => {
    if (!open || !uid) return;
    shownId.current = -1;
    load();
    const tick = setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(tick); document.removeEventListener('visibilitychange', onVis); };
  }, [open, uid, load]);

  /* Esc ปิด · โฟกัสช่องพิมพ์ตอนเปิด คืนโฟกัสปุ่มตอนปิด */
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      const f = requestAnimationFrame(() => (input.current ?? loginBtn.current)?.focus());
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
      document.addEventListener('keydown', onKey);
      return () => { cancelAnimationFrame(f); document.removeEventListener('keydown', onKey); };
    }
    if (wasOpen.current) { wasOpen.current = false; fab.current?.focus(); }
  }, [open, uid]);

  /* เปลี่ยนหน้าไป /support หรือ /admin ขณะเปิดอยู่ → ปิดกล่อง */
  useEffect(() => { if (hidden) setOpen(false); }, [hidden]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((!text.trim() && !photo) || !uid || busy) return;
    setBusy(true); setErr('');
    try { await sendSupport(sb, uid, text, photo, lang); } catch (e2) { return setErr(sendErrText(e2, lang)); } finally { setBusy(false); }
    setText(''); setPhoto(null);
    await load();
    input.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isSendEnter(e, coarse)) return;
    e.preventDefault();
    send();
  };

  if (hidden) return null;
  const title = t('คุยกับทีมงาน', 'Chat with our team');

  return (
    <div className="sw">
      {open && (
        <div className="sw-box" role="dialog" aria-modal="false" aria-labelledby="sw-title">
          <div className="sw-head">
            <b id="sw-title">{title}</b>
            <Link href="/support" className="sw-full" onClick={() => setOpen(false)}>{t('เปิดหน้าเต็ม', 'Open full page')}</Link>
            <button type="button" className="sw-x" onClick={() => setOpen(false)} aria-label={t('ปิดแชท', 'Close chat')}>✕</button>
          </div>

          {uid === undefined && <p className="note sw-pad">{t('กำลังโหลด...', 'Loading...')}</p>}

          {uid === null && (
            <div className="sw-pad sw-guest">
              <p>{t('เข้าสู่ระบบก่อน แล้วพิมพ์คุยกับทีมงานได้เลย เรื่องจอง จ่ายเงิน หรือเจอประกาศแปลกๆ', 'Log in to chat with our team about bookings, payments or suspicious listings.')}</p>
              <Link ref={loginBtn} className="btn" href={`/login?next=${encodeURIComponent(here)}`}>{t('เข้าสู่ระบบเพื่อคุยกับทีมงาน', 'Log in to chat with us')}</Link>
            </div>
          )}

          {uid && (
            <>
              <div className="sw-list" ref={list} aria-live="polite">
                {msgs === null && !loadErr && <p className="note">{t('กำลังโหลด...', 'Loading...')}</p>}
                {loadErr && <p className="err" role="alert">{loadErr} · {t('กำลังลองใหม่ให้อัตโนมัติ', 'Retrying automatically')}</p>}
                {msgs?.length === 0 && (
                  <div className="bubble them"><b style={{ fontSize: 13 }}>{t('ทีมงาน', 'Our team')}</b><div>{t('สวัสดีครับ มีอะไรให้ทีมงานช่วย พิมพ์ถามได้เลย ทีมงานจะรีบตอบกลับให้เร็วที่สุด', 'Hi! How can we help? Just type your question. We will reply as soon as possible.')}</div></div>
                )}
                {msgs?.map((m) => (
                  <div key={m.id} className={`bubble ${m.from_admin ? 'them' : 'me'}`}>
                    {m.from_admin && <b style={{ fontSize: 13 }}>{t('ทีมงาน', 'Our team')}</b>}
                    {m.image_path && <ChatPhoto path={m.image_path} />}
                    {msgText(m) && <div>{msgText(m)}</div>}
                    {m.image_purged_at && <div><i>{t('รูปถูกลบตามกำหนด 180 วัน', 'Photo deleted after 180 days')}</i></div>}
                    <small>{fmtTimeL(lang, m.created_at)}</small>
                  </div>
                ))}
              </div>
              <form className="sw-form" onSubmit={send}>
                {err && <div className="err" role="alert">{err} · {t('ลองใหม่อีกครั้ง หรือเปิดหน้าเต็ม', 'Please try again or open the full page.')}</div>}
                {photo && <PhotoPreview photo={photo} disabled={busy} onRemove={() => setPhoto(null)} />}
                <div className="sw-row">
                  <PhotoPicker photo={photo} disabled={busy} onChange={(f) => { setPhoto(f); setErr(''); }} />
                  <textarea ref={input} rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown}
                    aria-label={t('ข้อความถึงทีมงาน', 'Message to our team')} placeholder={coarse ? t('พิมพ์ข้อความ แล้วกดปุ่มส่ง', 'Type a message, then tap Send') : t('พิมพ์ข้อความ (Shift+Enter ขึ้นบรรทัดใหม่)', 'Type a message (Shift+Enter for new line)')} />
                  <button className="btn" disabled={busy || (!text.trim() && !photo)}>{busy ? t('กำลังส่ง...', 'Sending...') : t('ส่ง', 'Send')}</button>
                </div>
                {text.length > 1800 && <div className="note sw-cnt">{text.length.toLocaleString()}/2,000</div>}
              </form>
            </>
          )}
        </div>
      )}

      <button ref={fab} type="button" className="sw-fab" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        aria-label={open ? t('ปิดแชทกับทีมงาน', 'Close team chat') : unread ? t('คุยกับทีมงาน (มีข้อความใหม่)', 'Chat with our team (new message)') : title}>
        <Icon name="chat" size={26} />
        {unread && !open && <span className="sw-dot" aria-hidden="true" />}
      </button>
    </div>
  );
}
