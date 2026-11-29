'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Disputes from './Disputes';
import { createClient } from '@/lib/supabase/client';
import { errText, fmtTime } from '@/lib/db';

type Msg = { id: number; from_admin: boolean; body: string; created_at: string };

/** ขอความช่วยเหลือ: แชทกับแอดมิน · บัญชีที่ถูกระงับก็ใช้ได้ */
function SupportInner() {
  const router = useRouter();
  const payParam = Number(useSearchParams().get('pay')) || null;
  const sb = useMemo(() => createClient(), []);
  const [uid, setUid] = useState<string | null>(null);
  const [banned, setBanned] = useState<{ reason: string | null } | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);

  const load = async (id: string) => {
    const { data } = await sb.from('support_messages').select('id,from_admin,body,created_at').eq('user_id', id).order('created_at');
    setMsgs((data ?? []) as Msg[]);
    setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 50);
  };

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return router.replace('/login?next=/support');
      setUid(user.id);
      const { data: p } = await sb.from('profiles').select('banned_at,ban_reason').eq('id', user.id).single();
      if (p?.banned_at) setBanned({ reason: p.ban_reason });
      await load(user.id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !uid) return;
    setBusy(true); setErr('');
    const { error } = await sb.from('support_messages').insert({ user_id: uid, body: text.trim() });
    setBusy(false);
    if (error) return setErr(errText(error));
    setText('');
    await load(uid);
  };

  if (!uid) return <div className="wrap form"><p className="note">กำลังโหลด...</p></div>;
  return (
    <div className="wrap form">
      <h1>ติดต่อทีมงาน</h1>
      <p className="note" style={{ marginBottom: 12 }}>เรื่องจ่ายเงิน ขอเงินคืน เจอประกาศปลอม หรือบัญชีโดนระงับ พิมพ์บอกได้เลย ทีมงานตอบภายใน 24 ชม.</p>
      {banned && <div className="alert red"><b>บัญชีถูกระงับ</b> ({banned.reason})<br />ถ้าคิดว่าเข้าใจผิด เล่าให้ทีมงานฟังตรงนี้ได้</div>}
      <Disputes uid={uid} preselect={payParam} />
      <div className="box">
        <h2>ข้อความ</h2>
        <div className="chat">
          {msgs.length === 0 && <p className="note">ยังไม่มีข้อความ</p>}
          {msgs.map((m) => (
            <div key={m.id} className={`bubble ${m.from_admin ? 'them' : 'me'}`}>
              {m.from_admin && <b style={{ fontSize: 13 }}>ทีมงาน</b>}
              <div>{m.body}</div>
              <small>{fmtTime(m.created_at)}</small>
            </div>
          ))}
          <div ref={end} />
        </div>
        <form onSubmit={send} style={{ marginTop: 12 }}>
          <label htmlFor="sbody">ข้อความ</label>
          <textarea id="sbody" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์ข้อความ" />
          <div className="note" style={{ textAlign: 'right', margin: '2px 0 0' }}>{text.length}/2,000</div>
          {err && <div className="err">{err}</div>}
          <button className="btn" disabled={busy || !text.trim()} style={{ width: '100%', marginTop: 6 }}>{busy ? 'กำลังส่ง...' : 'ส่ง'}</button>
        </form>
      </div>
    </div>
  );
}

export default function SupportPage() {
  return <Suspense><SupportInner /></Suspense>;
}
