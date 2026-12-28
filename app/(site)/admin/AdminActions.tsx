'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshAll } from '@/lib/refresh-cache';
import { errText, fmtTime, must } from '@/lib/db';
import type { Settings } from '@/lib/db';
import { SUPPORT_COLS, isPdfPath, msgText, sendErrText, supportThread, uploadChatFile, type SupportMsg as SMsg } from '@/lib/support';
import SecureFile from './SecureFile';
import ChatFile, { FilePicker, FilePreview } from '@/components/site/ChatFile';
import { useT } from '@/components/site/LangProvider';
import { isSendEnter, useCoarsePointer } from '@/components/site/chat-input';

function useRpc() {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: string, args: Record<string, unknown>, after?: (data: unknown) => Promise<void> | void) => {
    setBusy(true); setErr('');
    const { data, error } = await sb.rpc(fn, args);
    if (error) { setBusy(false); setErr(errText(error)); return false; }
    if (after) await after(data);
    setBusy(false);
    await refreshAll().catch(() => {}); router.refresh();
    return true;
  };
  return { sb, busy, err, setErr, run };
}

/* ---------------- ประกาศ: ซ่อน / เปิดคืน / ลบถาวร ---------------- */
export function PostModeration({ postId, hidden }: { postId: number; hidden: boolean }) {
  const { sb, busy, err, setErr, run } = useRpc();
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  if (hidden) return (
    <div className="adm-act">
      <button className="btn sec" disabled={busy} onClick={() => run('admin_unhide_post', { p_post_id: postId })}>เปิดประกาศคืน</button>
      <DeleteBtn />
      {err && <span className="err">{err}</span>}
    </div>
  );
  function DeleteBtn() {
    return <button className="btn sec" style={{ color: '#d13c2f' }} disabled={busy} onClick={() => {
      if (!window.confirm('ลบประกาศนี้ถาวร? กู้คืนไม่ได้ · ถ้ามีประวัติการชำระเงินจะลบไม่ได้ (ใช้ซ่อนแทน)')) return;
      run('admin_delete_post', { p_post_id: postId }, async (paths) => {
        const list = (paths as string[] | null) ?? [];
        if (list.length) await sb.storage.from('room-photos').remove(list);
      });
    }}>ลบถาวร</button>;
  }
  return (
    <div style={{ minWidth: 260 }}>
      {!open ? (
        <div className="adm-act">
          <button className="btn sec" onClick={() => setOpen(true)}>ซ่อนประกาศ</button>
          <DeleteBtn />
        </div>
      ) : (
        <div>
          <input placeholder="เหตุผล (เจ้าของประกาศจะเห็น) เช่น รูปมีเบอร์โทร" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="adm-act" style={{ marginTop: 6 }}>
            <button className="btn" disabled={busy || !reason.trim()} onClick={() => run('admin_hide_post', { p_post_id: postId, p_reason: reason })}>ยืนยันซ่อน</button>
            <button className="btn sec" onClick={() => { setOpen(false); setErr(''); }}>ยกเลิก</button>
          </div>
        </div>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/* ---------------- ผู้ใช้: ระงับ / ยกเลิก / สิทธิ์แอดมิน ---------------- */
export function UserActions({ userId, banned, role, isSelf }: { userId: string; banned: boolean; role: string; isSelf: boolean }) {
  const { busy, err, run } = useRpc();
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  if (isSelf) return <span className="note">บัญชีของคุณ</span>;
  return (
    <div style={{ minWidth: 260 }}>
      <div className="adm-act">
        {banned
          ? <button className="btn" disabled={busy} onClick={() => window.confirm('ยกเลิกการระงับบัญชีนี้? ประกาศที่ถูกซ่อนเพราะระงับจะกลับมาแสดง') && run('admin_unban_user', { p_user: userId })}>ยกเลิกการระงับ</button>
          : role !== 'admin' && !open && <button className="btn sec" style={{ color: '#d13c2f' }} onClick={() => setOpen(true)}>ระงับบัญชี</button>}
        {!banned && (role === 'admin'
          ? <button className="btn sec" disabled={busy} onClick={() => window.confirm('ถอดสิทธิ์แอดมินของบัญชีนี้?') && run('admin_set_role', { p_user: userId, p_role: 'user' })}>ถอดสิทธิ์แอดมิน</button>
          : <button className="btn sec" disabled={busy} onClick={() => window.confirm('ตั้งบัญชีนี้เป็นแอดมิน? จะทำได้ทุกอย่างเหมือนคุณ (ต้องตั้งยืนยัน 2 ชั้นก่อนใช้งาน)') && run('admin_set_role', { p_user: userId, p_role: 'admin' })}>ตั้งเป็นแอดมิน</button>)}
      </div>
      {open && (
        <div style={{ marginTop: 6 }}>
          <input placeholder="เหตุผลการระงับ (ผู้ใช้จะเห็น)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="note" style={{ margin: '4px 0' }}>ผลทันที: ประกาศทั้งหมดถูกซ่อน · คำขอที่ค้างถูกยกเลิกและคืนสิทธิ์ให้อีกฝ่าย · ยังล็อกอินและติดต่อแอดมินได้</p>
          <div className="adm-act">
            <button className="btn" disabled={busy || !reason.trim()} onClick={() => run('admin_ban_user', { p_user: userId, p_reason: reason }).then((ok) => ok && setOpen(false))}>ยืนยันระงับ</button>
            <button className="btn sec" onClick={() => setOpen(false)}>ยกเลิก</button>
          </div>
        </div>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/* ---------------- รีวิว: ซ่อน / เปิดคืน · ลบคำตอบของเจ้าของโพสต์ ---------------- */
export function ReviewToggle({ id, hidden, hasReply = false }: { id: number; hidden: boolean; hasReply?: boolean }) {
  const { busy, err, run } = useRpc();
  return <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
    <button className="btn sec" disabled={busy} onClick={() => run('admin_set_review_hidden', { p_id: id, p_hidden: !hidden })}>{hidden ? 'เปิดรีวิวคืน' : 'ซ่อนรีวิว'}</button>
    {hasReply && <button className="btn sec" disabled={busy}
      onClick={() => confirm('ลบคำตอบของผู้ลงประกาศ? (ย้อนกลับไม่ได้ · เจ้าของตอบใหม่ได้)') && run('admin_clear_review_reply', { p_id: id })}>ลบคำตอบ</button>}
    {err && <span className="err">{err}</span>}
  </span>;
}

/* ---------------- ข้อความช่วยเหลือ: ตอบกลับ ---------------- */
const SUPPORT_POLL_MS = 5_000;
const FRESH_MS = 8_000;
/* รวมตาม id แล้วเรียงตามเวลา: ผล poll ที่มาช้ากว่าข้อมูลจาก router.refresh จะไม่ทำให้ข้อความหาย */
const mergeMsgs = (a: SMsg[], b: SMsg[]) => {
  const m = new Map<number, SMsg>();
  for (const x of a) m.set(x.id, x);
  for (const x of b) m.set(x.id, x);
  return [...m.values()].sort((x, y) => (+new Date(x.created_at) - +new Date(y.created_at)) || x.id - y.id);
};
const maxCustomerId = (rows: SMsg[]) => rows.reduce((n, m) => (m.from_admin ? n : Math.max(n, m.id)), 0);
const maxMsgId = (rows: SMsg[]) => rows.reduce((n, m) => Math.max(n, m.id), 0);
/* แอดมิน "เห็นจริง" = แท็บมองเห็น และหน้าต่างนี้โฟกัสอยู่ */
const adminSees = () => document.visibilityState === 'visible' && document.hasFocus();
/* RPC ยังไม่ถูก deploy → ไม่ต้องลองซ้ำทุกครั้ง */
const missingFn = (e: { code?: string } | null) => e?.code === '42883' || e?.code === 'PGRST202';

/* support_messages ไม่อยู่ใน realtime → poll ทุก 5 วิตอนแท็บมองเห็น ให้ข้อความลูกค้าขึ้นเองขณะเปิดห้องค้างไว้
   ห้องเก่าไม่ปนห้องใหม่เพราะ page.tsx ใส่ key={user_id} (remount) · ในคอมโพเนนต์เหลือแค่ seq กันผลรอบเก่า/หลัง unmount */
export function SupportReply({ userId, messages }: { userId: string; messages: SMsg[] }) {
  const { sb, busy: saving, err, setErr, run } = useRpc();
  const [uploading, setUploading] = useState(false);
  const busy = saving || uploading;
  const [file, setFile] = useState<File | null>(null);
  const router = useRouter();
  const routerRef = useRef(router); // อ้างผ่าน ref: markRead/accept ต้องคงที่ ไม่งั้น effect รับ prop วนรันทุก render
  routerRef.current = router;
  const { lang, t } = useT();
  const coarse = useCoarsePointer();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<SMsg[]>(messages);
  const [pollErr, setPollErr] = useState(false);
  const [jump, setJump] = useState(false);
  const [fresh, setFresh] = useState<ReadonlySet<number>>(() => new Set());
  const [missed, setMissed] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const tRef = useRef(t);
  tRef.current = t;
  const seq = useRef(0);
  const seenMax = useRef(maxCustomerId(messages));
  const maxId = useRef(maxMsgId(messages)); // poll ดึงเฉพาะ id ที่ใหม่กว่านี้
  const atBottom = useRef(true); // อัปเดตตอนเลื่อน · เนื้อหายาวขึ้นไม่ทำให้ค่านี้เปลี่ยน
  const forceBottom = useRef(false); // เพิ่งส่งเอง → เลื่อนลงล่างเสมอ
  const lastLen = useRef(-1);
  const missedRef = useRef(0);
  missedRef.current = missed;
  const unseen = useRef(false); // มีข้อความลูกค้าที่แอดมินยังไม่เห็น (ยังไม่ได้ mark)
  const markOff = useRef(false);
  const shownMax = useRef(0); // id ลูกค้าสูงสุดที่ render ขึ้นจอแล้วจริง (อัปเดตใน effect หลัง commit)
  const wantMark = useRef(false); // มีข้อความลูกค้าใหม่ขณะแอดมินเห็น → mark หลัง render เสร็จ
  const baseTitle = useRef<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  /* นับว่าแอดมินอ่านแล้ว · เงียบเมื่อผิดพลาด (ไม่ใช่สิ่งที่แอดมินต้องแก้) ไม่ให้แชทพัง
     refresh เฉพาะเมื่อมีแถวเปลี่ยนจริง: รอบถัดไปคืน 0 จึงไม่วน refresh ↔ mark */
  const markRead = useCallback(async () => {
    if (markOff.current) return;
    // mark เฉพาะที่ขึ้นจอแล้ว: ข้อความที่มาถึง DB แต่ยังไม่ render จะไม่ถูกนับว่าอ่าน
    const upto = shownMax.current;
    if (!upto) return;
    unseen.current = false;
    try {
      const { data, error } = await sb.rpc('admin_mark_support_read', { p_user: userId, p_upto: upto });
      if (error) { if (missingFn(error)) markOff.current = true; else unseen.current = true; return; }
      if (Number(data) > 0) routerRef.current.refresh();
    } catch { /* เน็ตหลุด → รอข้อความถัดไป/โฟกัสครั้งหน้าค่อย mark ใหม่ */ unseen.current = true; }
  }, [sb, userId]);

  /* แท็บไม่ได้โฟกัส → บอกจำนวนข้อความใหม่บนชื่อแท็บ · ตั้งซ้ำหลังโหลดเพราะ router.refresh อาจตั้ง title ทับ */
  const applyTitle = useCallback(() => {
    const n = missedRef.current;
    if (n > 0) {
      if (baseTitle.current === null) baseTitle.current = document.title;
      document.title = tRef.current(`(${n}) ข้อความใหม่ · ${baseTitle.current}`, `(${n}) new message${n > 1 ? 's' : ''} · ${baseTitle.current}`);
    } else if (baseTitle.current !== null) {
      document.title = baseTitle.current;
      baseTitle.current = null;
    }
  }, []);

  const accept = useCallback((incoming: SMsg[]) => {
    if (!incoming.length) return;
    setRows((prev) => mergeMsgs(prev, incoming));
    maxId.current = Math.max(maxId.current, maxMsgId(incoming));
    const ids = incoming.filter((m) => !m.from_admin && m.id > seenMax.current).map((m) => m.id);
    if (!ids.length) return;
    seenMax.current = Math.max(seenMax.current, ...ids);
    setFresh((s) => new Set([...s, ...ids]));
    const id = setTimeout(() => {
      timers.current = timers.current.filter((x) => x !== id);
      setFresh((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; });
    }, FRESH_MS);
    timers.current.push(id);
    if (adminSees()) wantMark.current = true; // ยังไม่ render → ให้ effect ของ rows เป็นคน mark
    else { unseen.current = true; setMissed((n) => n + ids.length); }
  }, []);

  /* poll ปกติดึงเฉพาะ id ใหม่กว่าที่มี · full = ดึงข้อความล่าสุดทั้งชุด (ยังไม่มีข้อความเลย / แท็บกลับมา)
     แท็บกลับมาดึงทั้งชุดเพื่อเก็บข้อความที่ id น้อยกว่าแต่ commit ทีหลัง ซึ่ง .gt อาจข้ามไป */
  const load = useCallback(async (full = false) => {
    const my = ++seq.current;
    let got: SMsg[] | null = null;
    try {
      got = !full && maxId.current > 0
        ? (must(await sb.from('support_messages').select(SUPPORT_COLS).eq('user_id', userId)
          .gt('id', maxId.current).order('created_at')) ?? []) as SMsg[]
        : await supportThread(sb, userId);
    } catch { /* โหลดไม่สำเร็จ แจ้งใต้แชท แล้วลองใหม่รอบหน้า */ }
    // มีรอบใหม่กว่าแล้ว หรือ unmount ไปแล้ว → ทิ้งผลนี้
    if (my !== seq.current) return;
    setPollErr(!got);
    if (!got) return;
    accept(got);
    applyTitle();
  }, [sb, userId, accept, applyTitle]);

  /* rows ถูก commit ขึ้นจอแล้ว → อัปเดต id ที่เห็นจริง แล้วค่อย mark (ต้องประกาศก่อน effect อื่นที่เรียก markRead) */
  useEffect(() => {
    shownMax.current = maxCustomerId(rows);
    if (wantMark.current) { wantMark.current = false; markRead(); }
  }, [rows, markRead]);

  /* router.refresh ไม่ล้าง useState → รับ prop ใหม่มารวมเอง */
  useEffect(() => { accept(messages); }, [messages, accept]);

  /* เปิดห้อง = แอดมินเลือกห้องนี้เอง → นับว่าอ่านทันที */
  useEffect(() => { markRead(); }, [markRead]);

  useEffect(() => {
    // กลับมาเห็น/โฟกัส: ล้างตัวนับบนชื่อแท็บ และ mark ถ้ามีข้อความที่ยังไม่ได้เห็นค้างอยู่
    const caughtUp = () => { setMissed(0); if (unseen.current) markRead(); };
    const tick = setInterval(() => { if (document.visibilityState === 'visible') load(); }, SUPPORT_POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') { caughtUp(); load(true); } };
    const onFocus = () => caughtUp();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(tick);
      seq.current++; // ผลที่ค้างอยู่ตอน unmount ถูกทิ้ง
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFocus);
    };
  }, [load, markRead]);

  useEffect(() => { applyTitle(); }, [missed, applyTitle]);
  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (baseTitle.current !== null) document.title = baseTitle.current;
  }, []);

  /* มีข้อความเพิ่ม: อยู่ล่างสุดอยู่แล้ว/เพิ่งส่งเอง → เลื่อนตาม · กำลังอ่านย้อนหลัง → ไม่กระชากจอ แสดงปุ่มแทน */
  useLayoutEffect(() => {
    const n = rows.length;
    if (n > lastLen.current) {
      const el = list.current;
      if (lastLen.current < 0 || atBottom.current || forceBottom.current) {
        if (el) el.scrollTop = el.scrollHeight;
        atBottom.current = true;
        setJump(false);
      } else setJump(true);
    }
    forceBottom.current = false;
    lastLen.current = n;
  }, [rows.length]);

  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current) setJump(false);
  };
  const toBottom = () => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
    atBottom.current = true;
    setJump(false);
  };

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy || (!text.trim() && !file)) return;
    let p_file: string | undefined;
    if (file) {
      setUploading(true); setErr('');
      try { p_file = await uploadChatFile(sb, userId, file, 'staff', lang); } catch (e2) { return setErr(sendErrText(e2, lang)); } finally { setUploading(false); }
    }
    const ok = await run('admin_reply_support', { p_user: userId, p_body: text, ...(p_file && { p_file }) });
    if (!ok) return;
    setText(''); setFile(null);
    forceBottom.current = true;
    load();
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isSendEnter(e, coarse)) return;
    e.preventDefault();
    send();
  };

  return (
    <div>
      <div className="chat-wrap">
        <div className="chat" style={{ maxHeight: 360 }} ref={list} onScroll={onScroll} aria-live="polite">
          {rows.map((m) => (
            <div key={m.id} className={`bubble ${m.from_admin ? 'me' : 'them'}${fresh.has(m.id) ? ' fresh' : ''}`}>
              {m.file_path && (m.from_admin ? <ChatFile path={m.file_path} /> : <SecureFile bucket="chat-files" path={m.file_path} label={isPdfPath(m.file_path) ? 'ไฟล์ PDF' : 'รูป'} purpose={`แชตช่วยเหลือ ข้อความ #${m.id}`} />)}
              {msgText(m) && <div>{msgText(m)}</div>}
              {m.file_purged_at && <div><i>{t('ไฟล์ถูกลบตามกำหนด 180 วัน', 'File deleted after 180 days')}</i></div>}
              <small>{m.from_admin ? t('แอดมิน · ', 'Admin · ') : ''}{fmtTime(m.created_at)}</small>
            </div>
          ))}
        </div>
        {jump && <button type="button" className="btn chat-jump" onClick={toBottom}>{t('ข้อความใหม่ ↓', 'New messages ↓')}</button>}
      </div>
      {pollErr && <p className="note" role="status">{t('โหลดข้อความใหม่ไม่สำเร็จ จะลองใหม่อัตโนมัติ', "Couldn't load new messages. Retrying automatically.")}</p>}
      <form onSubmit={send}>
        <textarea rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} style={{ marginTop: 8 }}
          aria-label={t('ข้อความตอบกลับถึงผู้ใช้', 'Reply to user')}
          placeholder={coarse ? t('พิมพ์ตอบกลับ แล้วกดปุ่มส่ง', 'Type a reply, then tap Send') : t('พิมพ์ตอบกลับ (Enter ส่ง · Shift+Enter ขึ้นบรรทัดใหม่)', 'Type a reply (Enter to send · Shift+Enter for new line)')} />
        {file && <div style={{ marginTop: 8 }}><FilePreview file={file} disabled={busy} onRemove={() => setFile(null)} /></div>}
        <div className="chat-send">
          <FilePicker file={file} disabled={busy} onChange={(f) => { setFile(f); setErr(''); }} />
          <button className="btn" disabled={busy || (!text.trim() && !file)}>{busy ? t('กำลังส่ง...', 'Sending...') : t('ส่งคำตอบ', 'Send reply')}</button>
        </div>
      </form>
      {err && <div className="err" role="alert">{err} · {t('ลองกดส่งใหม่อีกครั้ง', 'Please try sending again.')}</div>}
    </div>
  );
}

/* ---------------- ตั้งค่าระบบ: แสดงค่าเก่า → ใหม่ ก่อนบันทึก ---------------- */
const FIELDS: { key: keyof Settings; label: string; unit: string; min: number; max: number; step: number; pct?: boolean }[] = [
  { key: 'booking_rate', label: 'ค่าจองห้อง', unit: '% ของเงินประกัน หรือมูลค่าสัญญา (ขายต่อ)', min: 0.1, max: 20, step: 0.1, pct: true },
  { key: 'booking_pay_min', label: 'เวลาให้ผู้จองชำระ (ล็อกห้อง)', unit: 'นาที', min: 5, max: 1440, step: 5 },
  { key: 'reserve_hold_h', label: 'ติดจองแล้วเงียบ เปลี่ยนเป็นเต็มหลัง', unit: 'ชั่วโมง', min: 1, max: 720, step: 1 },
  { key: 'max_active_requests', label: 'จองค้างชำระพร้อมกันได้', unit: 'ห้อง', min: 1, max: 10, step: 1 },
  { key: 'rerequest_cooldown_h', label: 'จองห้องเดิมซ้ำได้อีกหลัง', unit: 'ชั่วโมง (0 = ไม่จำกัด)', min: 0, max: 168, step: 0.5 },
  { key: 'status_confirm_days', label: 'เจ้าของต้องกดยืนยันสถานะห้องทุก', unit: 'วัน (ไม่กด = ประกาศปิดเป็นส่วนตัว)', min: 1, max: 60, step: 1 },
];
const show = (f: (typeof FIELDS)[number], v: number) => (f.pct ? +(v * 100).toFixed(2) : +v);

export function SettingsForm({ s }: { s: Settings }) {
  const { busy, err, setErr, run } = useRpc();
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(FIELDS.map((f) => [f.key, String(show(f, s[f.key] as number))])));
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState(false);
  const changes = FIELDS.filter((f) => vals[f.key] !== '' && Number(vals[f.key]) !== show(f, s[f.key] as number));
  const bad = FIELDS.find((f) => vals[f.key] === '' || Number.isNaN(Number(vals[f.key])) || Number(vals[f.key]) < f.min || Number(vals[f.key]) > f.max);

  const save = () => {
    const p: Record<string, number> = {};
    for (const f of changes) p[f.key] = f.pct ? Number(vals[f.key]) / 100 : Number(vals[f.key]);
    run('admin_update_settings', { p }).then((ok) => { if (ok) { setConfirm(false); setDone(true); } });
  };

  return (
    <div>
      {done && <div className="alert ok">บันทึกแล้ว · ค่าจองใหม่ใช้กับการจองหลังจากนี้ การจองที่รอชำระอยู่ยังใช้ยอดเดิม</div>}
      <div className="set-grid">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label htmlFor={`s-${f.key}`}>{f.label}</label>
            <input id={`s-${f.key}`} type="number" min={f.min} max={f.max} step={f.step} value={vals[f.key]}
              onChange={(e) => { setVals({ ...vals, [f.key]: e.target.value }); setConfirm(false); setDone(false); setErr(''); }} />
            <div className="note" style={{ margin: '2px 0 0' }}>{f.unit} · ได้ {f.min}–{f.max}</div>
          </div>
        ))}
      </div>
      {bad && <div className="err">&quot;{bad.label}&quot; ต้องอยู่ระหว่าง {bad.min}–{bad.max}</div>}
      {!confirm ? (
        <button className="btn" style={{ marginTop: 12 }} disabled={!changes.length || !!bad} onClick={() => setConfirm(true)}>ตรวจสอบก่อนบันทึก ({changes.length} รายการ)</button>
      ) : (
        <div className="alert" style={{ marginTop: 12 }}>
          <b>ยืนยันการเปลี่ยนแปลง</b>
          <table className="diff"><tbody><tr><th>รายการ</th><th>เดิม</th><th>ใหม่</th></tr>
            {changes.map((f) => <tr key={f.key}><td>{f.label}</td><td>{show(f, s[f.key] as number)} {f.unit}</td><td className="chg">{vals[f.key]} {f.unit}</td></tr>)}
          </tbody></table>
          <p className="note">มีผลกับการจองใหม่เท่านั้น · บันทึกในประวัติการทำงานของแอดมิน</p>
          <div className="adm-act">
            <button className="btn" disabled={busy} onClick={save}>{busy ? 'กำลังบันทึก...' : 'ยืนยันบันทึก'}</button>
            <button className="btn sec" onClick={() => setConfirm(false)}>แก้ไขต่อ</button>
          </div>
        </div>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}
