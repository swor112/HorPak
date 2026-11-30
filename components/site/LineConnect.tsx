'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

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
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  if (linked && friend) return compact ? null : (
    <div className="line-card"><b>เชื่อม LINE แล้ว</b> มีคนขอห้องเมื่อไหร่ ระบบส่งแจ้งเตือนเข้า LINE ของคุณทันที
      <div style={{ marginTop: 8 }}><button type="button" className="linkbtn" disabled={busy || gone}
        onClick={async () => { setBusy(true); await createClient().rpc('unlink_line'); setGone(true); location.reload(); }}>ยกเลิกการเชื่อม</button></div>
    </div>
  );
  if (!CHANNEL) return compact ? null : <div className="line-card"><b>เชื่อม LINE รับแจ้งเตือน</b><p className="note" style={{ margin: '4px 0 0' }}>ระบบเชื่อม LINE กำลังจะเปิดเร็ว ๆ นี้</p></div>;
  return (
    <div className="line-card">
      <h2>{linked ? 'คุณบล็อกหรือลบ LINE ของหอชัวร์ไว้' : 'เชื่อม LINE เพื่อไม่พลาดคนสนใจห้อง'}</h2>
      {!compact && <ul>
        <li>มีคนกดขอห้อง ระบบแจ้งเข้า LINE ทันที พร้อมเวลาที่ต้องชำระ</li>
        <li>ประกาศสำคัญจากทีมงาน (นาน ๆ ครั้ง ไม่มีโฆษณา)</li>
        <li>ระบบไม่เห็นแชตหรือรายชื่อเพื่อนใน LINE ของคุณ</li>
      </ul>}
      {compact && <p className="note" style={{ margin: '0 0 10px' }}>{linked ? 'เพิ่มเพื่อนใหม่เพื่อรับแจ้งเตือนเมื่อมีคนขอห้อง' : 'รับแจ้งเตือนเข้า LINE ทันทีเมื่อมีคนขอห้อง ไม่ต้องคอยเข้าเว็บ'}</p>}
      <button type="button" className="lbtn" disabled={busy} onClick={() => { setBusy(true); startLineLink(after); }}>
        {busy ? 'กำลังเปิด LINE...' : linked ? 'เพิ่มเพื่อน LINE หอชัวร์อีกครั้ง' : 'เชื่อมต่อ LINE'}
      </button>
      {skipHref && <p className="note" style={{ textAlign: 'center', marginTop: 10 }}><a href={skipHref}>ไว้ทีหลัง</a></p>}
    </div>
  );
}
