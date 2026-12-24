'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import Icon, { type IconName } from './Icon';
import { useT } from './LangProvider';
import type { T } from '@/lib/i18n';
import { safeNext } from '@/lib/safe-next';

type N = { id: number; kind: 'booking' | 'system' | 'admin' | 'news' | 'update'; title: string; body: string | null; link: string | null; created_at: string };

const KIND: Record<N['kind'], { icon: IconName; label: [string, string] }> = {
  booking: { icon: 'calendar', label: ['การจอง', 'Booking'] },
  system: { icon: 'shield', label: ['ระบบ', 'System'] },
  admin: { icon: 'megaphone', label: ['จากทีมงาน', 'From our team'] },
  news: { icon: 'news', label: ['ข่าวสาร', 'News'] },
  update: { icon: 'sparkles', label: ['อัปเดต', 'Update'] },
};

const POLL_MS = 30_000;

const ago = (tx: T, en: boolean, t: string) => {
  const m = Math.max(0, Math.round((Date.now() - +new Date(t)) / 60000));
  if (m < 1) return tx('เมื่อกี้', 'just now');
  if (m < 60) return tx(`${m} นาทีที่แล้ว`, `${m} min ago`);
  const h = Math.round(m / 60);
  if (h < 24) return tx(`${h} ชม.ที่แล้ว`, `${h} h ago`);
  const d = Math.round(h / 24);
  return d < 7 ? tx(`${d} วันที่แล้ว`, `${d} d ago`) : new Date(t).toLocaleDateString(en ? 'en-GB' : 'th-TH', { day: 'numeric', month: 'short' });
};

/**
 * กระดิ่งแจ้งเตือน: ตัวเลขยังไม่อ่าน · กดเปิดแล้วโหลดรายการล่าสุด และนับว่าอ่านแล้วทั้งหมด
 * มีทั้งแจ้งเตือนจากระบบ (จอง ยืนยันตัวตน คืนเงิน ข้อความทีมงาน) และข่าวสาร/อัปเดตที่แอดมินส่ง
 */
export default function NotifBell({ unread: init, seenAt }: { unread: number; seenAt: string | null }) {
  const sb = useMemo(() => createClient(), []);
  const { lang, t } = useT();
  const en = lang === 'en';
  const [unread, setUnread] = useState(init);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<N[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [lastSeen, setLastSeen] = useState(seenAt);
  const box = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const openRef = useRef(open);
  openRef.current = open;
  // เพิ่มค่าทุกครั้งที่เปิดกล่อง (ก่อน mark seen) → ผลนับที่ยิงไปก่อนหน้าแล้วกลับมาทีหลังจะถูกทิ้ง ไม่ทำให้ตัวเลขเด้งกลับ
  const epoch = useRef(0);
  const firstPath = useRef(true);

  useEffect(() => { setUnread(init); }, [init]);

  /* กระดิ่งอยู่ใน layout ไม่ remount → เช็กตัวเลขซ้ำทุก 30 วิ (แท็บมองเห็น) ตอนกลับมาที่แท็บ และตอนเปลี่ยนหน้า
     เปิดกล่องอยู่ไม่เช็ก เพราะกำลังนับว่าอ่านแล้ว */
  const check = useRef(async () => {});
  check.current = async () => {
    if (openRef.current) return;
    const at = epoch.current;
    const { data, error } = await sb.rpc('notif_unread');
    if (error || openRef.current || epoch.current !== at) return;
    setUnread(Number(data) || 0);
  };
  useEffect(() => {
    const tick = setInterval(() => { if (document.visibilityState === 'visible') check.current(); }, POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') check.current(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(tick); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  useEffect(() => {
    // รอบแรกค่าจาก server สดอยู่แล้ว ไม่ต้องยิงซ้ำ
    if (firstPath.current) { firstPath.current = false; return; }
    check.current();
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  /* โหลดรายการก่อน แล้วค่อยนับว่าอ่านแล้ว · โหลดไม่สำเร็จ = ยังไม่ได้อ่าน ตัวเลขต้องอยู่เหมือนเดิม */
  const load = async () => {
    epoch.current++;
    setFailed(false);
    const { data, error } = await sb.from('notifications').select('id,kind,title,body,link,created_at').order('created_at', { ascending: false }).limit(30);
    if (error) return setFailed(true);
    setItems((data as N[] | null) ?? []);
    if (unread === 0) return;
    const { error: e2 } = await sb.rpc('notif_mark_seen');
    if (e2) return;
    setUnread(0);
    setTimeout(() => setLastSeen(new Date().toISOString()), 4000);
  };
  const toggle = () => {
    setOpen(!open);
    if (!open) void load();
  };

  return (
    <div className="bell" ref={box}>
      <button type="button" className={`bell-b${unread ? ' has' : ''}`} onClick={toggle} aria-expanded={open} aria-haspopup="true"
        aria-label={unread ? t(`แจ้งเตือน ยังไม่อ่าน ${unread} รายการ`, `Notifications, ${unread} unread`) : t('แจ้งเตือน', 'Notifications')}>
        <Icon name="bell" size={21} />
        {unread > 0 && <span className="bell-n">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-p" role="dialog" aria-label={t('แจ้งเตือน', 'Notifications')}>
          <div className="bell-h"><b>{t('แจ้งเตือน', 'Notifications')}</b></div>
          {failed ? <p className="bell-e" role="alert">{t('โหลดแจ้งเตือนไม่สำเร็จ', 'Could not load notifications')} <button type="button" className="linkbtn" onClick={load}>{t('ลองใหม่', 'Try again')}</button></p>
            : items === null ? <p className="bell-e">{t('กำลังโหลด...', 'Loading...')}</p>
            : items.length === 0 ? <div className="bell-e"><Icon name="bell" size={28} /><span>{t('ยังไม่มีแจ้งเตือน', 'No notifications yet')}</span></div>
            : <ul className="bell-l">
                {items.map((n) => {
                  // ลิงก์ต้องเป็น path ในเว็บเท่านั้น (ฐานข้อมูลตรวจแล้ว ตรวจซ้ำกัน /<tab>/host ที่เบราว์เซอร์ตัดเป็น //host)
                  const href = n.link ? safeNext(n.link, '') : '';
                  const fresh = !lastSeen || +new Date(n.created_at) > +new Date(lastSeen);
                  const inner = <>
                    <span className={`bn-i k-${n.kind}`}><Icon name={KIND[n.kind].icon} size={18} /></span>
                    <span className="bn-t"><b>{n.title}</b>{n.body && <span>{n.body}</span>}<small>{en ? KIND[n.kind].label[1] : KIND[n.kind].label[0]} · {ago(t, en, n.created_at)}</small></span>
                    {fresh && <span className="bn-dot" aria-label={t('ใหม่', 'New')} />}
                  </>;
                  return <li key={n.id} className={fresh ? 'new' : undefined}>
                    {href ? <Link href={href} onClick={() => setOpen(false)}>{inner}</Link> : <div>{inner}</div>}
                  </li>;
                })}
              </ul>}
        </div>
      )}
    </div>
  );
}
