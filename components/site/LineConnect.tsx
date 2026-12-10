'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useT } from './LangProvider';

const CHANNEL = process.env.NEXT_PUBLIC_LINE_LOGIN_CHANNEL_ID;

/** เปิดหน้า LINE Login (ขอเพิ่ม OA เป็นเพื่อนไปพร้อมกัน) · กลับมาที่ /line/callback */
export function startLineLink(after: string) {
  const state = crypto.randomUUID();
  try { sessionStorage.setItem('line_state', state); sessionStorage.setItem('line_after', after); } catch { /* โหมดส่วนตัว */ }
  const u = new URL('https://access.line.me/oauth2/v2.1/authorize');
  u.search = new URLSearchParams({
    response_type: 'code', client_id: CHANNEL ?? '', redirect_uri: `${location.origin}/line/callback`,
    state, scope: 'profile openid', bot_prompt: 'aggressive',
  }).toString();
  location.href = u.toString();
}

type Props = { linked: boolean; friend: boolean; after?: string; skipHref?: string; compact?: boolean };

/** กล่องแนะนำเชื่อม LINE สำหรับคนลงประกาศ (หลังยืนยันตัวตนผ่าน / หน้าประกาศของฉัน) */
export default function LineConnect({ linked, friend, after = '/seller', skipHref, compact }: Props) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  if (linked && friend) return compact ? null : (
    <div className="line-card"><b>{t('เชื่อม LINE แล้ว', 'LINE connected')}</b> {t('มีคนขอห้องเมื่อไหร่ ระบบส่งแจ้งเตือนเข้า LINE ของคุณทันที', 'We alert you on LINE as soon as someone requests a room.')}
      <div style={{ marginTop: 8 }}><button type="button" className="linkbtn" disabled={busy || gone}
        onClick={async () => { setBusy(true); await createClient().rpc('unlink_line'); setGone(true); location.reload(); }}>{t('ยกเลิกการเชื่อม', 'Disconnect')}</button></div>
    </div>
  );
  if (!CHANNEL) return compact ? null : <div className="line-card"><b>{t('เชื่อม LINE รับแจ้งเตือน', 'Get alerts on LINE')}</b><p className="note" style={{ margin: '4px 0 0' }}>{t('ระบบเชื่อม LINE กำลังจะเปิดเร็ว ๆ นี้', 'LINE connection is coming soon')}</p></div>;
  return (
    <div className="line-card">
      <h2>{linked ? t('คุณบล็อกหรือลบ LINE ของหอชัวร์ไว้', 'You blocked or removed HorSure on LINE') : t('เชื่อม LINE เพื่อไม่พลาดคนสนใจห้อง', 'Connect LINE so you never miss an interested renter')}</h2>
      {!compact && <ul>
        <li>{t('มีคนกดขอห้อง ระบบแจ้งเข้า LINE ทันที พร้อมเวลาที่ต้องชำระ', 'Instant LINE alert when someone requests a room, with the payment deadline')}</li>
        <li>{t('ประกาศสำคัญจากทีมงาน (นาน ๆ ครั้ง ไม่มีโฆษณา)', 'Important notices from our team (rarely, no ads)')}</li>
        <li>{t('ระบบไม่เห็นแชตหรือรายชื่อเพื่อนใน LINE ของคุณ', 'We cannot see your LINE chats or friends')}</li>
      </ul>}
      {compact && <p className="note" style={{ margin: '0 0 10px' }}>{linked ? t('เพิ่มเพื่อนใหม่เพื่อรับแจ้งเตือนเมื่อมีคนขอห้อง', 'Add us as a friend again to get room request alerts') : t('รับแจ้งเตือนเข้า LINE ทันทีเมื่อมีคนขอห้อง ไม่ต้องคอยเข้าเว็บ', 'Get instant LINE alerts for room requests, no need to keep checking the site')}</p>}
      <button type="button" className="lbtn" disabled={busy} onClick={() => { setBusy(true); startLineLink(after); }}>
        {busy ? t('กำลังเปิด LINE...', 'Opening LINE...') : linked ? t('เพิ่มเพื่อน LINE หอชัวร์อีกครั้ง', 'Add HorSure on LINE again') : t('เชื่อมต่อ LINE', 'Connect LINE')}
      </button>
      {skipHref && <p className="note" style={{ textAlign: 'center', marginTop: 10 }}><a href={skipHref}>{t('ไว้ทีหลัง', 'Later')}</a></p>}
    </div>
  );
}
