'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { refreshAll } from '@/lib/refresh-cache';
import { errText } from '@/lib/db';
import { NotImageError, cleanHero } from '@/lib/image';
import {
  COLOR_PRESETS, DEFAULT_THEME, MAX_SUB, MAX_TITLE, contrastWithWhite, heroUrl, isHex, shade, type SiteTheme,
} from '@/lib/theme';

const FILE_MAX_MB = 25;

/** แท็บ "หน้าตาเว็บ": สีหลัก รูปหน้าแรก หัวข้อ คำโปรย · มีตัวอย่างให้ดูก่อนบันทึก */
export default function ThemeForm({ t }: { t: SiteTheme }) {
  const router = useRouter();
  const sb = useMemo(() => createClient(), []);
  const [color, setColor] = useState(t.primary_color);
  const [title, setTitle] = useState(t.hero_title ?? '');
  const [sub, setSub] = useState(t.hero_sub ?? '');
  const [heroPath, setHeroPath] = useState<string | null>(t.hero_path);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  const ok = isHex(color);
  const contrast = ok ? contrastWithWhite(color) : 0;
  const tooLight = ok && contrast < 3;
  const img = preview ?? heroUrl(heroPath);
  const changed = color !== t.primary_color || title !== (t.hero_title ?? '') || sub !== (t.hero_sub ?? '')
    || heroPath !== t.hero_path || !!file;
  const touch = () => { setDone(false); setErr(''); };

  const pickFile = (f: File | null) => {
    touch();
    if (f && f.size > FILE_MAX_MB * 1024 * 1024) return setErr(`รูปใหญ่เกิน ${FILE_MAX_MB} MB เลือกรูปอื่น`);
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
  };

  const save = async () => {
    if (!ok) return setErr('รหัสสีไม่ถูกต้อง');
    if (tooLight) return setErr('สีอ่อนเกินไป ตัวหนังสือสีขาวบนปุ่มจะอ่านไม่ออก ลองเลือกสีเข้มขึ้น');
    setBusy(true); touch();
    let path = heroPath;
    try {
      if (file) {
        let clean: File;
        try { clean = await cleanHero(file); } catch (e) {
          throw new Error(e instanceof NotImageError ? 'ไฟล์นี้ไม่ใช่รูปภาพ เลือกรูป JPG, PNG หรือ WebP' : 'ย่อรูปนี้ไม่ได้ ลองเลือกรูปอื่น');
        }
        path = `site/hero-${Date.now()}.jpg`;
        const up = await sb.storage.from('site-assets').upload(path, clean, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
      }
      const { error } = await sb.rpc('admin_update_theme', { p_color: color.toLowerCase(), p_title: title, p_sub: sub, p_hero_path: path });
      if (error) {
        // บันทึกไม่ผ่าน: ลบรูปที่เพิ่งอัปโหลด ไม่ให้ค้างในที่เก็บไฟล์
        if (path && file) await sb.storage.from('site-assets').remove([path]);
        throw error;
      }
      // ลบรูปหน้าแรกเก่าที่ไม่ใช้แล้ว (ถ้าลบไม่สำเร็จก็ไม่เป็นไร)
      if (t.hero_path && t.hero_path !== path) await sb.storage.from('site-assets').remove([t.hero_path]);
      setHeroPath(path); setFile(null); setPreview(null); setDone(true);
      await refreshAll().catch(() => {}); router.refresh();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    touch();
    setColor(DEFAULT_THEME.color); setTitle(''); setSub(''); setHeroPath(null); setFile(null); setPreview(null);
  };

  const c = ok ? color : DEFAULT_THEME.color;
  const dark = shade(c, -0.45);

  return (
    <div className="theme-grid">
      <div>
        <label>สีหลัก (ปุ่ม ลิงก์ แถบหน้าแรก)</label>
        <div className="swatches">
          {COLOR_PRESETS.map((p) => (
            <button key={p.hex} type="button" title={p.name} aria-label={p.name} style={{ background: p.hex }}
              className={color.toLowerCase() === p.hex ? 'on' : undefined} onClick={() => { touch(); setColor(p.hex); }} />
          ))}
        </div>
        <div className="colorrow">
          <input type="color" aria-label="เลือกสีเอง" value={c} onChange={(e) => { touch(); setColor(e.target.value); }} />
          <input aria-label="รหัสสี" value={color} maxLength={7} onChange={(e) => { touch(); setColor(e.target.value.trim()); }} placeholder="#1a5fd0" />
        </div>
        {!ok && <div className="err">ใส่รหัสสีแบบ #1a5fd0</div>}
        {ok && contrast < 4.5 && (
          <div className={tooLight ? 'err' : 'note'}>{tooLight ? 'สีอ่อนเกินไป ตัวหนังสือบนปุ่มจะอ่านไม่ออก บันทึกไม่ได้' : 'สีค่อนข้างอ่อน ตัวหนังสือบนปุ่มอาจอ่านยากนิดหน่อย'}</div>
        )}

        <label htmlFor="th-img" style={{ marginTop: 14 }}>รูปหน้าแรก</label>
        <input id="th-img" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
        <p className="note">แนะนำรูปแนวนอน กว้าง 1600px ขึ้นไป ไม่เกิน {FILE_MAX_MB} MB (ระบบย่อให้เอง) · ข้อความจะทับรูป เลือกรูปที่ไม่มีตัวหนังสือเยอะ
          {(heroPath || file) && <> · <button type="button" className="linkbtn" onClick={() => { touch(); setHeroPath(null); setFile(null); setPreview(null); }}>ใช้รูปเดิมของเว็บ</button></>}
        </p>

        <label htmlFor="th-title" style={{ marginTop: 14 }}>หัวข้อหน้าแรก</label>
        <input id="th-title" maxLength={MAX_TITLE} value={title} onChange={(e) => { touch(); setTitle(e.target.value); }} placeholder={DEFAULT_THEME.title} />
        <label htmlFor="th-sub" style={{ marginTop: 10 }}>คำโปรยใต้หัวข้อ</label>
        <textarea id="th-sub" rows={3} maxLength={MAX_SUB} value={sub} onChange={(e) => { touch(); setSub(e.target.value); }} placeholder={DEFAULT_THEME.sub} />
        <p className="note">เว้นว่างไว้ = ใช้ข้อความเดิม · ห้ามใส่เบอร์โทรหรือ LINE</p>
      </div>

      <div>
        <label>ตัวอย่าง</label>
        <div className="prev">
          <div className="ph" style={{ background: dark }}>
            <div className="bgi" style={{ backgroundImage: `url("${img}")` }} />
            <div className="ov" style={{ background: `linear-gradient(180deg,${dark}d9 0%,${dark}b3 45%,${dark}40 100%)` }} />
            <b>{title.trim() || DEFAULT_THEME.title}</b>
            <span>{sub.trim() || DEFAULT_THEME.sub}</span>
          </div>
          <div className="pc">
            <span className="pb" style={{ background: c }}>ค้นหา</span>
            <span style={{ color: c, fontWeight: 600 }}>ลิงก์ตัวอย่าง</span>
            <span style={{ color: c, fontWeight: 700, marginLeft: 'auto' }}>3,500 <small style={{ color: 'var(--mute)', fontWeight: 400 }}>บาท/เดือน</small></span>
          </div>
        </div>
        <p className="note">ตัวอย่างนี้ยังไม่ขึ้นเว็บจริง จนกว่าจะกดบันทึก</p>

        {done && <div className="alert ok">บันทึกแล้ว เว็บเปลี่ยนแล้ว ลองเปิดหน้าแรกดูได้เลย</div>}
        {err && <div className="err">{err}</div>}
        <div className="adm-act" style={{ marginTop: 10 }}>
          <button className="btn" disabled={busy || !changed || !ok || tooLight} onClick={save}>{busy ? 'กำลังบันทึก...' : 'บันทึก'}</button>
          <button className="btn sec" type="button" disabled={busy} onClick={reset}>กลับเป็นค่าเริ่มต้น</button>
        </div>
      </div>
    </div>
  );
}
