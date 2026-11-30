'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

/** กลับจาก LINE Login: ส่งโค้ดให้ Edge Function "line" ผูกบัญชี (ค่าลับของ LINE อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น) */
function Callback() {
  const sp = useSearchParams();
  const sb = useMemo(() => createClient(), []);
  const [state, setState] = useState<'working' | 'ok' | 'nofriend' | 'error'>('working');
  const [msg, setMsg] = useState('');
  const [after, setAfter] = useState('/seller');

  useEffect(() => {
    (async () => {
      let saved = ''; let back = '/seller';
      try { saved = sessionStorage.getItem('line_state') ?? ''; back = sessionStorage.getItem('line_after') || '/seller'; } catch { /* */ }
      setAfter(/^\/(?![\/\\])/.test(back) ? back : '/seller');
      if (sp.get('error')) { setState('error'); setMsg('คุณยกเลิกการเชื่อม LINE'); return; }
      const code = sp.get('code');
      if (!code || !saved || sp.get('state') !== saved) { setState('error'); setMsg('ลิงก์ไม่ถูกต้องหรือหมดอายุ ลองกดเชื่อมต่อใหม่'); return; }
      const { data, error } = await sb.functions.invoke('line', { body: { action: 'link', code, redirect_uri: `${location.origin}/line/callback` } });
      if (error) {
        let m = 'เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง';
        try { m = (await (error as { context?: Response }).context?.json())?.error ?? m; } catch { /* */ }
        setState('error'); setMsg(m); return;
      }
      setState(data?.friend ? 'ok' : 'nofriend');
    })();
  }, [sb, sp]);

  return (
    <div className="wrap"><div className="box auth">
      <h2>เชื่อม LINE</h2>
      {state === 'working' && <p className="note">กำลังเชื่อมต่อ...</p>}
      {state === 'ok' && <div className="alert ok">เชื่อม LINE แล้ว มีคนขอห้องเมื่อไหร่ ระบบแจ้งเข้า LINE ของคุณทันที</div>}
      {state === 'nofriend' && <div className="alert">เชื่อมบัญชีแล้ว แต่ยังไม่ได้เพิ่ม LINE หอชัวร์เป็นเพื่อน ระบบจึงยังส่งแจ้งเตือนไม่ได้ เพิ่มเพื่อนได้จากหน้าประกาศของฉัน</div>}
      {state === 'error' && <div className="alert red">{msg}</div>}
      {state !== 'working' && <Link className="btn" href={after} style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>ไปต่อ</Link>}
    </div></div>
  );
}

export default function LineCallbackPage() {
  return <Suspense><Callback /></Suspense>;
}
