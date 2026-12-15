'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText, fmtTime } from '@/lib/db';
import type { Settings } from '@/lib/db';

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
    router.refresh();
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
export function SupportReply({ userId, messages }: { userId: string; messages: { id: number; from_admin: boolean; body: string; created_at: string }[] }) {
  const { busy, err, run } = useRpc();
  const [text, setText] = useState('');
  return (
    <div>
      <div className="chat" style={{ maxHeight: 360 }}>
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.from_admin ? 'me' : 'them'}`}>
            <div>{m.body}</div><small>{m.from_admin ? 'แอดมิน · ' : ''}{fmtTime(m.created_at)}</small>
          </div>
        ))}
      </div>
      <textarea rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์ตอบกลับ" style={{ marginTop: 8 }} />
      <button className="btn" disabled={busy || !text.trim()} style={{ marginTop: 6 }}
        onClick={() => run('admin_reply_support', { p_user: userId, p_body: text }).then((ok) => ok && setText(''))}>ส่งคำตอบ</button>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/* ---------------- ตั้งค่าระบบ: แสดงค่าเก่า → ใหม่ ก่อนบันทึก ---------------- */
const FIELDS: { key: keyof Settings; label: string; unit: string; min: number; max: number; step: number; pct?: boolean }[] = [
  { key: 'booking_rate', label: 'ค่าจองห้อง', unit: '% ของค่าห้อง/เดือน หรือมูลค่าสัญญา', min: 0.1, max: 20, step: 0.1, pct: true },
  { key: 'booking_pay_min', label: 'เวลาให้ผู้จองชำระ (ล็อกห้อง)', unit: 'นาที', min: 5, max: 1440, step: 5 },
  { key: 'reserve_hold_h', label: 'ติดจองแล้วเงียบ เปลี่ยนเป็นเต็มหลัง', unit: 'ชั่วโมง', min: 1, max: 720, step: 1 },
  { key: 'max_active_requests', label: 'จองค้างชำระพร้อมกันได้', unit: 'ห้อง', min: 1, max: 10, step: 1 },
  { key: 'rerequest_cooldown_h', label: 'จองห้องเดิมซ้ำได้อีกหลัง', unit: 'ชั่วโมง (0 = ไม่จำกัด)', min: 0, max: 168, step: 0.5 },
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

/* ---------------- กันบอท: ยืนยันว่าไม่ใช่บอทก่อนจองห้อง ---------------- */
export function CaptchaToggle({ on }: { on: boolean }) {
  const { busy, err, run } = useRpc();
  const hasKey = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return (
    <div style={{ marginTop: 18, borderTop: '1px dashed var(--line)', paddingTop: 12 }}>
      <b>ยืนยันว่าไม่ใช่บอทก่อนจองห้อง (Cloudflare Turnstile)</b>
      <p className="note" style={{ margin: '4px 0 8px' }}>
        ตอนนี้: <b>{on ? 'เปิด' : 'ปิด'}</b> · กันบอทสมัครหลายบัญชีแล้วไล่ล็อกห้องว่าง · ผู้ใช้ส่วนใหญ่ผ่านเองโดยไม่ต้องคลิก
        <br />เปิดได้หลังตั้ง NEXT_PUBLIC_TURNSTILE_SITE_KEY (Vercel) และ TURNSTILE_SECRET (Supabase Edge Functions) แล้วเท่านั้น ไม่งั้นจะจองไม่ได้ทั้งเว็บ
      </p>
      {!hasKey && !on && <div className="alert">ยังไม่พบ NEXT_PUBLIC_TURNSTILE_SITE_KEY ในเว็บนี้ ตั้งค่าก่อนแล้ว deploy ใหม่</div>}
      <button className={on ? 'btn sec' : 'btn'} disabled={busy || (!on && !hasKey)} onClick={() => run('admin_set_captcha', { p_on: !on })}>
        {busy ? 'กำลังบันทึก...' : on ? 'ปิดการยืนยัน' : 'เปิดการยืนยัน'}
      </button>
      {err && <div className="err">{err}</div>}
    </div>
  );
}
