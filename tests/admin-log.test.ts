import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADMIN_ACTIONS } from '@/lib/admin-log';

/* ชื่อคำสั่งที่ฐานข้อมูลบันทึก (อ่านจาก migration ทุกไฟล์) ต้องมีชื่อไทยครบ และไม่มีชื่อเกินที่ไม่มีใครบันทึก */
const DIR = join(__dirname, '../supabase/migrations');
const sql = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(DIR, f), 'utf8')).join('\n').replace(/--[^\n]*/g, '');

/** ชื่อที่ประกอบตอนรัน: ต่อท้ายด้วยค่าที่ฟังก์ชันรับได้ */
const SUFFIX: Record<string, string[]> = {
  dispute_: ['investigating', 'refunded', 'closed'],
  service_partner_: ['approve', 'reject', 'hide', 'show'],
  direct_blocked_terms_: ['insert', 'update', 'delete'],
};
/** 'direct_' || ชื่อตาราง || '_' || คำสั่ง: อ่านจาก trigger audit_admin_write */
const direct = [...sql.matchAll(/after ([a-z ]+?) on public\.(\w+)\s+for each row execute function public\.audit_admin_write/g)]
  .filter((m) => m[2] !== 'blocked_terms')
  .flatMap((m) => m[1].split(' or ').map((op) => `direct_${m[2]}_${op.trim()}`));

const firstArg = (from: number) => {
  let depth = 0, quoted = false, i = from;
  for (; i < sql.length; i++) {
    const c = sql[i];
    if (c === "'") quoted = !quoted;
    else if (!quoted && c === '(') depth++;
    else if (!quoted && c === ')') depth--;
    else if (!quoted && c === ',' && depth === 0) break;
  }
  return sql.slice(from, i);
};
const logged = new Set<string>(direct);
for (const m of sql.matchAll(/perform public\.log_admin\(/g)) {
  const arg = firstArg(m.index + m[0].length);
  if (arg.includes('tg_table_name')) continue; // = direct ด้านบน
  // case when p_action = 'hide' then 'a' else 'b' end → เอาเฉพาะผลลัพธ์
  const names = /\bthen\b/.test(arg) ? [...arg.matchAll(/(?:then|else)\s+'([a-z_]+)'/g)] : [...arg.matchAll(/'([a-z_]+)'/g)];
  for (const [, n] of names) for (const x of n.endsWith('_') ? SUFFIX[n].map((s) => n + s) : [n]) logged.add(x);
}
for (const m of sql.matchAll(/insert into public\.admin_log\s*\([^)]*\)\s*values\s*\(\s*[\w.]+(?:\(\))?\s*,\s*'([a-z_]+)'/g)) logged.add(m[1]);

describe('ประวัติแอดมิน: ชื่อไทยของคำสั่ง', () => {
  it('อ่าน migration เจอคำสั่งครบทุกแบบ (กันเทสต์ผ่านเพราะอ่านไม่เจอ)', () => {
    expect(logged.size).toBeGreaterThan(45);
    for (const a of ['verify_approve', 'payment_reject', 'dispute_refunded', 'direct_posts_update', 'direct_blocked_terms_delete', 'service_partner_show', 'pdpa_purge', 'pdpa_delete']) expect(logged).toContain(a);
  });
  it('ทุกคำสั่งที่ฐานข้อมูลบันทึกมีชื่อไทย', () => {
    expect([...logged].filter((a) => !ADMIN_ACTIONS[a]).sort()).toEqual([]);
  });
  it('ไม่มีชื่อที่ไม่มีใครบันทึก (ยกเว้นคำสั่งเก่าที่ยังอยู่ในประวัติ)', () => {
    expect(Object.keys(ADMIN_ACTIONS).filter((a) => !logged.has(a)).sort()).toEqual(['line_broadcast']);
  });
  it('ทุกชื่อเป็นภาษาไทยและไม่ซ้ำกัน', () => {
    const names = Object.values(ADMIN_ACTIONS);
    for (const n of names) expect(n).toMatch(/[ก-๙]/);
    expect(new Set(names).size).toBe(names.length);
  });
});
