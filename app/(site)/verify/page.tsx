'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import LineConnect from '@/components/site/LineConnect';
import { VERIFY_MAX_BYTES, fmtSize, shrinkImage } from '@/lib/image';

type Profile = { id: string; verify_status: string; verify_reason: string | null; verified_name: string | null; nickname: string | null; phone: string | null; line_id: string | null; line_user_id: string | null; line_friend: boolean };

const SIZE_NOTE = 'รูปไม่เกิน 2 MB · ถ้าใหญ่กว่านี้ระบบย่อให้อัตโนมัติ ตัวหนังสือบนบัตรยังอ่านชัด';

/** ช่องเลือกไฟล์: ย่อรูปให้ไม่เกิน 2 MB ทันทีที่เลือก แล้วแสดงขนาดที่จะส่ง */
function FilePick({ id, accept, file, onFile, pdf }: { id: string; accept: string; file: File | null; onFile: (f: File | null) => void; pdf?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (f: File | undefined) => {
    setErr('');
    onFile(null);
    if (!f) return;
    if (!f.type.startsWith('image/')) {
      if (f.size > VERIFY_MAX_BYTES) return setErr(`ไฟล์ PDF ใหญ่ ${fmtSize(f.size)} เกิน 2 MB · ถ่ายเป็นรูปแทน ระบบจะย่อให้เอง`);
      return onFile(f);
    }
    setBusy(true);
    try { onFile(await shrinkImage(f)); } catch (e) { setErr(e instanceof Error ? e.message : 'อ่านรูปนี้ไม่ได้ ลองเลือกรูปอื่น'); } finally { setBusy(false); }
  };
  return (
    <>
      <input id={id} type="file" accept={accept} onChange={(e) => pick(e.target.files?.[0])} />
      <p className="note">{busy ? 'กำลังย่อรูป...' : file ? `พร้อมส่ง · ${fmtSize(file.size)}` : pdf ? 'รูปหรือ PDF ไม่เกิน 2 MB · รูปที่ใหญ่กว่านี้ระบบย่อให้อัตโนมัติ' : SIZE_NOTE}</p>
      {err && <div className="err">{err}</div>}
    </>
  );
}

const ext = (f: File) => (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');

/** ยืนยันตัวตนผู้ลงประกาศ: รูปคู่บัตร + รหัส → แอดมินตรวจภายใน 24 ชม. */
function VerifyForm() {
  const router = useRouter();
  const kind = useSearchParams().get('kind') === 'resale' ? 'resale' : 'rent';
  const sb = useMemo(() => createClient(), []);
  // รหัสออกโดยเซิร์ฟเวอร์ (ผู้ใช้เลือกเองไม่ได้) กันการใช้รูปคู่บัตรที่ขโมยมา
  const [code, setCode] = useState('');
  const [me, setMe] = useState<Profile | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [line, setLine] = useState('');
  const [card, setCard] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [doc, setDoc] = useState<File | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user) return router.replace(`/login?next=/verify?kind=${kind}`);
      const { data } = await sb.from('profiles').select('id,verify_status,verify_reason,verified_name,nickname,phone,line_id,line_user_id,line_friend').eq('id', user.id).single();
      setMe(data as Profile);
      // ใช้ข้อมูลที่กรอกตอนสมัครเป็นค่าเริ่มต้น แก้ได้
      if (data) { setName(data.nickname ?? ''); setPhone(data.phone ?? ''); setLine(data.line_id ?? ''); }
      if (data && (data.verify_status === 'none' || data.verify_status === 'rejected')) {
        const { data: c } = await sb.rpc('get_verify_code');
        setCode((c as string) ?? '');
      }
    })();
  }, [sb, router, kind]);

  if (!me) return <div className="wrap form"><p className="note">กำลังโหลด...</p></div>;

  // อนุมัติแล้ว: แนะนำเชื่อม LINE ก่อนไปลงประกาศ
  if (me.verify_status === 'approved') return (
    <div className="wrap form" style={{ maxWidth: 560 }}>
      <div className="alert ok">ทีมงานอนุมัติตัวตนแล้ว ({me.verified_name})</div>
      <LineConnect linked={!!me.line_user_id} friend={me.line_friend} after={`/post/new?kind=${kind}`} skipHref={`/post/new?kind=${kind}`} />
      {me.line_user_id && me.line_friend && <Link className="btn" href={`/post/new?kind=${kind}`} style={{ display: 'flex', justifyContent: 'center' }}>ไปลงประกาศ</Link>}
    </div>
  );
  if (me.verify_status === 'pending') return (
    <div className="wrap form"><div className="alert lock-a"><b>ได้รับข้อมูลแล้ว</b><br />ทีมงานตรวจให้ภายใน 24 ชม. เมื่อผ่านแล้ว กลับมาที่หน้านี้เพื่อเชื่อม LINE รับแจ้งเตือนคนสนใจห้อง แล้วลงประกาศได้เลย</div></div>
  );

  const submit = async () => {
    setErr('');
    const miss = [];
    if (!name.trim()) miss.push('ชื่อ-นามสกุลตามบัตร');
    if (!phone.trim()) miss.push('เบอร์โทร');
    if (!line.trim()) miss.push('LINE ID');
    if (!card) miss.push('รูปหน้าบัตรประชาชน');
    if (!selfie) miss.push('รูปถ่ายคู่บัตรประชาชน');
    if (kind === 'resale' && !doc) miss.push('สัญญาเช่า');
    if (!ok) miss.push('ความยินยอม');
    if (!code) miss.push('รหัสยืนยัน (ลองโหลดหน้าใหม่)');
    if (miss.length) return setErr('ยังขาด: ' + miss.join(', '));
    setBusy(true);
    try {
      const t = Date.now();
      const selfiePath = `${me.id}/selfie-${t}.${ext(selfie!)}`;
      const up1 = await sb.storage.from('id-verification').upload(selfiePath, selfie!, { contentType: selfie!.type });
      if (up1.error) throw up1.error;
      const cardPath = `${me.id}/card-${t}.${ext(card!)}`;
      const up0 = await sb.storage.from('id-verification').upload(cardPath, card!, { contentType: card!.type });
      if (up0.error) throw up0.error;
      let docPath: string | null = null;
      if (doc) {
        docPath = `${me.id}/doc-${t}.${ext(doc)}`;
        const up2 = await sb.storage.from('id-verification').upload(docPath, doc, { contentType: doc.type });
        if (up2.error) throw up2.error;
      }
      const { error } = await sb.rpc('submit_verification', {
        p_kind: kind, p_full_name: name, p_phone: phone, p_line: line, p_code: code, p_selfie_path: selfiePath, p_card_path: cardPath, p_doc_path: docPath,
      });
      if (error) throw error;
      setMe({ ...me, verify_status: 'pending' });
      window.scrollTo(0, 0);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wrap form">
      <h1>ยืนยันตัวตน</h1>
      <p className="note" style={{ marginBottom: 16 }}>ทำครั้งเดียวต่อบัญชี คนหาห้องจะได้มั่นใจว่าไม่ใช่ประกาศปลอม</p>
      {me.verify_status === 'rejected' && <div className="alert red"><b>รอบที่แล้วไม่ผ่าน</b> เพราะ {me.verify_reason}<br />แก้ตามนี้แล้วส่งใหม่ด้านล่างได้เลย</div>}
      <div className="box">
        <label htmlFor="vname">ชื่อ-นามสกุล ตามบัตรประชาชน <em>*</em></label>
        <input id="vname" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="ต้องตรงกับบัตรและชื่อบัญชีที่ใช้โอน" />
        <div className="grid2" style={{ marginTop: 10 }}>
          <div><label htmlFor="vphone">เบอร์โทรศัพท์ <em>*</em></label><input id="vphone" type="tel" inputMode="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><label htmlFor="vline">LINE ID <em>*</em></label><input id="vline" maxLength={50} value={line} onChange={(e) => setLine(e.target.value)} /></div>
        </div>
        <div className="howto"><b>1. รูปหน้าบัตรประชาชน</b><ol>
          <li>วางบัตรบนพื้นเรียบ ถ่ายตรง ๆ ให้เห็นทั้งใบ ตัวหนังสืออ่านออก ไม่สะท้อนแสง</li>
          <li>ต้องเห็นชื่อ-นามสกุล รูปหน้า และวันหมดอายุชัดเจน</li>
          <li>ควรปิดช่องศาสนาและหมู่เลือด (ไม่จำเป็นต่อการตรวจ)</li></ol></div>
        <label htmlFor="vcard">รูปหน้าบัตรประชาชน <em>*</em></label>
        <FilePick id="vcard" accept="image/jpeg,image/png,image/webp" file={card} onFile={setCard} />
        <div className="howto"><b>2. รูปถ่ายคู่บัตรประชาชน</b><ol>
          <li>ถือบัตรไว้ข้างหน้า ให้เห็นหน้าคุณและหน้าบัตรชัดในรูปเดียว</li>
          <li>ถือกระดาษเขียนรหัส <b className="vcode">{code || 'กำลังโหลด...'}</b> ไว้ในรูปด้วย</li>
          </ol></div>
        <label htmlFor="vselfie">รูปถ่ายคู่บัตรประชาชน <em>*</em></label>
        <FilePick id="vselfie" accept="image/jpeg,image/png,image/webp" file={selfie} onFile={setSelfie} />
        <div className="howto"><b>3. {kind === 'resale' ? 'สัญญาเช่า' : 'หลักฐานความเป็นเจ้าของหอ'}</b></div>
        <label htmlFor="vdoc">
          {kind === 'resale' ? <>สัญญาเช่า (ชื่อตรงกับบัตร) <em>*</em></> : 'หลักฐานความเป็นเจ้าของ (บิลค่าไฟอาคาร หรือใบอนุญาตหอพัก) · ไม่บังคับ ได้ป้าย "ตรวจสอบที่พักแล้ว"'}
        </label>
        <FilePick id="vdoc" accept="image/jpeg,image/png,image/webp,application/pdf" file={doc} onFile={setDoc} pdf />
        <p className="note">ทีมงานดูเองภายใน 24 ชม. · ระบบเก็บรูปและข้อมูลนี้แบบส่วนตัวไว้เป็นหลักฐานกันการโกง ผ่าน: เก็บตลอดที่บัญชียังใช้งาน · ไม่ผ่าน: ลบอัตโนมัติใน 90 วัน เปิดดูได้เฉพาะแอดมินและทุกครั้งถูกบันทึก</p>
        <label className="chk"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> ยินยอมให้หอชัวร์เก็บรูปบัตร รูปคู่บัตร และข้อมูลนี้เพื่อยืนยันตัวตนและป้องกันการฉ้อโกง (อ่าน <a href="/privacy" target="_blank">นโยบายความเป็นส่วนตัว</a>)</label>
        {err && <div className="err">{err}</div>}
        <button className="btn" disabled={busy || !code} onClick={submit} style={{ width: '100%', marginTop: 10 }}>{busy ? 'กำลังส่ง...' : !code ? 'กำลังโหลดรหัส...' : 'ส่งให้ทีมงานตรวจ'}</button>
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return <Suspense><VerifyForm /></Suspense>;
}
