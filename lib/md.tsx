import type { ReactNode } from 'react';
import { safeNext } from './safe-next';

/**
 * แปลงข้อความแบบ Markdown อย่างง่ายเป็น React (ไม่ใช้ HTML ดิบ จึงแทรกสคริปต์ไม่ได้)
 * รองรับ: ### หัวข้อย่อย · - รายการ · | ตาราง | · **ตัวหนา** · [ข้อความ](ลิงก์) · ย่อหน้า
 * ลิงก์รับเฉพาะ https:// · path ในเว็บ (/...) · mailto:อีเมล
 */

// path ในเว็บผ่าน safeNext (กัน //host, /\host) · ลิงก์ภายนอกรับเฉพาะ https (ไม่รับ javascript: data: http:)
const safeHref = (u: string) => {
  if (u.startsWith('/')) return safeNext(u, '') || null;
  if (/^mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(u)) return u;
  return /^https:\/\/[^\s/\\]/i.test(u) ? u : null;
};

/** ตัวหนาและลิงก์ในบรรทัด */
export function inline(text: string, key = ''): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1] !== undefined) out.push(<b key={k}>{inline(m[1], k)}</b>);
    else {
      const href = safeHref(m[3]);
      const ext = href?.startsWith('http');
      out.push(href ? <a key={k} href={href} {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{m[2]}</a> : m[2]);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const isSep = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

/** แปลงทั้งก้อน (ไม่รวมหัวข้อ ##) เป็นรายการ element */
export function blocks(src: string, key = 'b'): ReactNode[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  let n = 0;
  while (i < lines.length) {
    const line = lines[i];
    const k = `${key}${n++}`;
    if (!line.trim()) { i++; continue; }
    if (/^#{3,6}\s/.test(line)) { out.push(<h3 key={k}>{inline(line.replace(/^#+\s*/, ''), k)}</h3>); i++; continue; }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ''));
      out.push(<ul key={k}>{items.map((t, j) => <li key={j}>{inline(t, `${k}-${j}`)}</li>)}</ul>);
      continue;
    }
    if (line.trim().startsWith('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]));
      out.push(
        <div className="tscroll" key={k}><table className="pgrid">
          <thead><tr>{head.map((h, j) => <th key={j}>{inline(h, `${k}h${j}`)}</th>)}</tr></thead>
          <tbody>{rows.map((r, a) => <tr key={a}>{head.map((_, j) => <td key={j}>{inline(r[j] ?? '', `${k}${a}-${j}`)}</td>)}</tr>)}</tbody>
        </table></div>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^#{2,6}\s/.test(lines[i]) && !/^\s*[-*]\s+/.test(lines[i]) && !lines[i].trim().startsWith('|')) para.push(lines[i++].trim());
    if (!para.length) { out.push(<p key={k}>{inline(line.trim(), k)}</p>); i++; continue; }
    out.push(<p key={k}>{inline(para.join(' '), k)}</p>);
  }
  return out;
}

/** แยกเป็นส่วนนำ (ก่อน ## แรก) และหัวข้อ ## แต่ละหัวข้อ */
export function sections(src: string): { intro: string; list: { title: string; body: string }[] } {
  const parts = src.replace(/\r\n?/g, '\n').split(/^##\s+/m);
  const intro = parts.shift() ?? '';
  return { intro, list: parts.map((p) => { const nl = p.indexOf('\n'); return nl < 0 ? { title: p.trim(), body: '' } : { title: p.slice(0, nl).trim(), body: p.slice(nl + 1) }; }) };
}

/** หน้านโยบาย: ส่วนนำแสดงเลย · แต่ละหัวข้อเป็นปุ่มสีฟ้าที่ย่อไว้ กดเพื่อเปิดอ่าน */
export function Policy({ src }: { src: string }) {
  const { intro, list } = sections(src);
  return (
    <>
      {blocks(intro, 'i')}
      <div className="pol">
        {list.map((s, j) => (
          <details key={j} className="pol-s">
            <summary>{inline(s.title, `t${j}`)}</summary>
            <div className="pol-b">{blocks(s.body, `s${j}-`)}</div>
          </details>
        ))}
      </div>
    </>
  );
}
