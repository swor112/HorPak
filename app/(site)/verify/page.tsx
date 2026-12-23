'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errText } from '@/lib/db';
import { NotImageError, VERIFY_MAX_BYTES, fmtSize, shrinkImage, sniffFile } from '@/lib/image';
import { useT } from '@/components/site/LangProvider';
import { fixed } from '@/lib/i18n';

type Profile = { id: string; verify_status: string; verify_reason: string | null; verified_name: string | null; nickname: string | null; phone: string | null; line_id: string | null };


/** ช่องเลือกไฟล์: ย่อรูปให้ไม่เกิน 200 KB ทันทีที่เลือก แล้วแสดงขนาดที่จะส่ง */
function FilePick({ id, accept, file, onFile, pdf }: { id: string; accept: string; file: File | null; onFile: (f: File | null) => void; pdf?: boolean }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (f: File | undefined) => {
    setErr('');
    onFile(null);
    if (!f) return;
    // ตรวจชนิดจากหัวไฟล์จริง ไม่เชื่อนามสกุล
    const kind = await sniffFile(f);
    if (kind === 'pdf' && pdf) {
      if (f.size > VERIFY_MAX_BYTES) return setErr(t(`ไฟล์ PDF ใหญ่ ${fmtSize(f.size)} เกิน 2 MB · ถ่ายเป็นรูปแทน ระบบจะย่อให้เอง`, `This PDF is ${fmtSize(f.size)}, over 2 MB · take a photo instead and we will shrink it`));
      return onFile(new File([f], 'doc.pdf', { type: 'application/pdf' }));
    }
    if (kind !== 'jpeg' && kind !== 'png' && kind !== 'webp') {
      return setErr(pdf ? t('ไฟล์นี้ไม่ใช่รูปหรือ PDF เลือกไฟล์ JPG, PNG, WebP หรือ PDF', 'This is not an image or PDF. Choose a JPG, PNG, WebP or PDF file.') : t('ไฟล์นี้ไม่ใช่รูปภาพ เลือกรูป JPG, PNG หรือ WebP', 'This is not an image. Choose a JPG, PNG or WebP photo.'));
    }
    setBusy(true);
    try { onFile(await shrinkImage(f)); } catch (e) { setErr(e instanceof NotImageError ? t('อ่านรูปนี้ไม่ได้ ลองเลือกรูปอื่น', 'Could not read this image. Try another one.') : t('ย่อรูปให้ไม่เกิน 200 KB ไม่ได้ ลองถ่ายใหม่หรือเลือกรูปอื่น', 'Could not shrink it under 200 KB. Retake or choose another image.')); } finally { setBusy(false); }
  };
  return (
    <>
      <input id={id} type="file" accept={accept} onChange={(e) => pick(e.target.files?.[0])} />
      <p className="note">{busy ? t('กำลังย่อรูป...', 'Shrinking image...') : file ? t(`พร้อมส่ง · ${fmtSize(file.size)}`, `Ready · ${fmtSize(file.size)}`) : pdf ? t('รูปไม่เกิน 200 KB หรือ PDF ไม่เกิน 2 MB · รูปที่ใหญ่กว่านี้ระบบย่อให้อัตโนมัติ', 'Images up to 200 KB or PDF up to 2 MB · larger images are shrunk automatically') : t('รูปไม่เกิน 200 KB · ถ้าใหญ่กว่านี้ระบบย่อให้อัตโนมัติ ตัวหนังสือบนบัตรยังอ่านชัด', 'Images up to 200 KB · larger ones are shrunk automatically and the ID text stays readable')}</p>
      {err && <div className="err">{err}</div>}
    </>
  );
}

/** ไฟล์ผ่าน FilePick แล้วเป็น JPEG ที่วาดใหม่ หรือ PDF ที่ตรวจหัวไฟล์แล้วเท่านั้น */
const ext = (f: File) => (f.type === 'application/pdf' ? 'pdf' : 'jpg');

/** ยืนยันตัวตนผู้ลงประกาศ: รูปคู่บัตร + รหัส → แอดมินตรวจภายใน 24 ชม. */
function VerifyForm() {
  const router = useRouter();
  const kp = useSearchParams().get('kind');
  // บ้านเช่ายืนยันตัวตนแบบเจ้าของ (rent) แต่ยืนยันเสร็จต้องพากลับไปฟอร์มบ้านเช่า
  // พาร์ทเนอร์บริการเสริม: ยืนยันแค่บัตร + รูปคู่บัตร ไม่มีเอกสารความเป็นเจ้าของ · เสร็จแล้วกลับไปหน้าสมัครพาร์ทเนอร์
  const kind = kp === 'resale' ? 'resale' : kp === 'partner' ? 'partner' : 'rent';
  const house = kp === 'house';
  const partner = kind === 'partner';
  const back = house ? 'house' : kind;
  const sb = useMemo(() => createClient(), []);
  const { lang, t: tx } = useT();
  // รหัสออกโดยเซิร์ฟเวอร์ (ผู้ใช้เลือกเองไม่ได้) กันการใช้รูปคู่บัตรที่ขโมยมา
  const [code, setCode] = useState('');
  // พาร์ทเนอร์: ใบสมัครที่รอตรวจ (ต้องเลือกบริการก่อนยืนยันตัวตน)
  const [applied, setApplied] = useState(false);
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
      if (!user) return router.replace(`/login?next=/verify?kind=${back}`);
      const { data } = await sb.from('profiles').select('id,verify_status,verify_reason,verified_name,nickname,phone,line_id').eq('id', user.id).single();
      if (partner) {
        const { data: sp } = await sb.rpc('my_service_partners');
        setApplied(((sp ?? []) as { review_status: string }[]).some((x) => x.review_status === 'pending'));
      }
      setMe(data as Profile);
      // ใช้ข้อมูลที่กรอกตอนสมัครเป็นค่าเริ่มต้น แก้ได้
      if (data) { setName(data.nickname ?? ''); setPhone(data.phone ?? ''); setLine(data.line_id ?? ''); }
      if (data && (data.verify_status === 'none' || data.verify_status === 'rejected')) {
        const { data: c } = await sb.rpc('get_verify_code');
        setCode((c as string) ?? '');
      }
    })();
  }, [sb, router, back, partner]);

  if (!me) return <div className="wrap form"><p className="note">{tx('กำลังโหลด...', 'Loading...')}</p></div>;

  // อนุมัติแล้ว: ไปลงประกาศได้เลย
  if (me.verify_status === 'approved') return (
    <div className="wrap form" style={{ maxWidth: 560 }}>
      <div className="alert ok">{tx('ทีมงานอนุมัติตัวตนแล้ว', 'Your identity is approved')} ({me.verified_name})</div>
      {partner
        ? <Link className="btn" href="/services/join" style={{ display: 'flex', justifyContent: 'center' }}>{tx('ไปหน้าใบสมัครพาร์ทเนอร์', 'Go to my partner application')}</Link>
        : <Link className="btn" href={`/post/new?kind=${back}`} style={{ display: 'flex', justifyContent: 'center' }}>{tx('ไปลงประกาศ', 'Post a listing')}</Link>}
    </div>
  );
  if (me.verify_status === 'pending') return (
    <div className="wrap form"><div className="alert lock-a"><b>{tx('ได้รับข้อมูลแล้ว', 'We got your details')}</b><br />{partner ? <>{tx('ทีมงานตรวจให้ภายใน 24 ชม. อนุมัติแล้วร้านของคุณขึ้นหน้าบริการเสริมทันที', 'Our team reviews within 24 hours. Once approved, you appear on the services page right away.')} <Link href="/services/join">{tx('ดูใบสมัคร', 'View application')}</Link></> : tx('ทีมงานตรวจให้ภายใน 24 ชม. เมื่อผ่านแล้ว กลับมาที่หน้านี้แล้วลงประกาศได้เลย', 'Our team reviews within 24 hours. Once approved, come back here and post your listing.')}</div></div>
  );
  if (partner && !applied) return (
    <div className="wrap form" style={{ maxWidth: 560 }}>
      <div className="alert">{tx('เลือกบริการที่จะสมัครและกรอกใบสมัครก่อน แล้วค่อยยืนยันตัวตน', 'Choose a service and fill in the application first, then verify your identity.')}</div>
      <Link className="btn" href="/services/join" style={{ display: 'flex', justifyContent: 'center' }}>{tx('ไปเลือกบริการ', 'Choose a service')}</Link>
    </div>
  );

  const submit = async () => {
    setErr('');
    const miss = [];
    if (!name.trim()) miss.push(tx('ชื่อ-นามสกุลตามบัตร', 'full name on ID'));
    if (!phone.trim()) miss.push(tx('เบอร์โทร', 'phone'));
    if (!line.trim()) miss.push('LINE ID');
    if (!card) miss.push(tx('รูปหน้าบัตรประชาชน', 'ID card photo'));
    if (!selfie) miss.push(tx('รูปถ่ายคู่บัตรประชาชน', 'selfie with ID card'));
    if (kind === 'resale' && !doc) miss.push(tx('สัญญาเช่า', 'lease contract'));
    if (!ok) miss.push(tx('ความยินยอม', 'consent'));
    if (!code) miss.push(tx('รหัสยืนยัน (ลองโหลดหน้าใหม่)', 'verification code (try reloading)'));
    if (miss.length) return setErr(tx('ยังขาด: ', 'Missing: ') + miss.join(', '));
    setBusy(true);
    try {
      const t = Date.now();
      const selfiePath = `${me.id}/selfie-${t}.${ext(selfie!)}`;
      const up1 = await sb.storage.from('id-verification').upload(selfiePath, selfie!, { contentType: selfie!.type === 'application/pdf' ? 'application/pdf' : 'image/jpeg' });
      if (up1.error) throw up1.error;
      const cardPath = `${me.id}/card-${t}.${ext(card!)}`;
      const up0 = await sb.storage.from('id-verification').upload(cardPath, card!, { contentType: card!.type === 'application/pdf' ? 'application/pdf' : 'image/jpeg' });
      if (up0.error) throw up0.error;
      let docPath: string | null = null;
      if (doc && !partner) {
        docPath = `${me.id}/doc-${t}.${ext(doc)}`;
        const up2 = await sb.storage.from('id-verification').upload(docPath, doc, { contentType: doc.type === 'application/pdf' ? 'application/pdf' : 'image/jpeg' });
        if (up2.error) throw up2.error;
      }
      const { error } = await sb.rpc('submit_verification', {
        p_kind: kind, p_full_name: name, p_phone: phone, p_line: line, p_code: code, p_selfie_path: selfiePath, p_card_path: cardPath, p_doc_path: docPath,
      });
      if (error) throw error;
      setMe({ ...me, verify_status: 'pending' });
      window.scrollTo(0, 0);
    } catch (e) {
      setErr(errText(e, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wrap form">
      <h1>{tx('ยืนยันตัวตน', 'Verify your identity')}</h1>
      <p className="note" style={{ marginBottom: 16 }}>{partner ? tx('ทำครั้งเดียวต่อบัญชี พาร์ทเนอร์บริการเสริมทุกรายต้องยืนยันตัวตนก่อนขึ้นหน้าเว็บ ลูกค้าจะได้มั่นใจ', 'Once per account. Every service partner verifies their identity before appearing on the site, so customers can trust them.') : tx('ทำครั้งเดียวต่อบัญชี คนหาห้องจะได้มั่นใจว่าไม่ใช่ประกาศปลอม', 'Once per account, so renters know your listing is not fake.')}</p>
      {me.verify_status === 'rejected' && <div className="alert red"><b>{tx('รอบที่แล้วไม่ผ่าน', 'Last attempt was rejected')}</b> {tx('เพราะ', 'because:')} {fixed(lang, me.verify_reason)}<br />{tx('แก้ตามนี้แล้วส่งใหม่ด้านล่างได้เลย', 'Fix it and resubmit below.')}</div>}
      <div className="box">
        <label htmlFor="vname">{tx('ชื่อ-นามสกุล ตามบัตรประชาชน', 'Full name as on your ID card')} <em>*</em></label>
        <input id="vname" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={tx('ต้องตรงกับบัตรและชื่อบัญชีที่ใช้โอน', 'Must match your ID and the bank account you receive money in')} />
        <div className="grid2" style={{ marginTop: 10 }}>
          <div><label htmlFor="vphone">{tx('เบอร์โทรศัพท์', 'Phone')} <em>*</em></label><input id="vphone" type="tel" inputMode="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><label htmlFor="vline">LINE ID <em>*</em></label><input id="vline" maxLength={50} value={line} onChange={(e) => setLine(e.target.value)} /></div>
        </div>
        <div className="howto"><b>{tx('1. รูปหน้าบัตรประชาชน', '1. Photo of your ID card')}</b><ol>
          <li>{tx('วางบัตรบนพื้นเรียบ ถ่ายตรง ๆ ให้เห็นทั้งใบ ตัวหนังสืออ่านออก ไม่สะท้อนแสง', 'Lay the card flat and shoot straight on: whole card visible, text readable, no glare')}</li>
          <li>{tx('ต้องเห็นชื่อ-นามสกุล รูปหน้า และวันหมดอายุชัดเจน', 'Name, photo and expiry date must be clear')}</li>
          <li>{tx('ควรปิดช่องศาสนาและหมู่เลือด (ไม่จำเป็นต่อการตรวจ)', 'Cover the religion and blood type fields (not needed)')}</li></ol></div>
        <label htmlFor="vcard">{tx('รูปหน้าบัตรประชาชน', 'ID card photo')} <em>*</em></label>
        <FilePick id="vcard" accept="image/jpeg,image/png,image/webp" file={card} onFile={setCard} />
        <div className="howto"><b>{tx('2. รูปถ่ายคู่บัตรประชาชน', '2. Selfie with your ID card')}</b><ol>
          <li>{tx('ถือบัตรไว้ข้างหน้า ให้เห็นหน้าคุณและหน้าบัตรชัดในรูปเดียว', 'Hold the card in front so your face and the card are both clear in one photo')}</li>
          <li>{tx('ถือกระดาษเขียนรหัส', 'Also hold a paper with the code')} <b className="vcode">{code || tx('กำลังโหลด...', 'Loading...')}</b> {tx('ไว้ในรูปด้วย', 'in the photo')}</li>
          </ol>
          <figure className="vex">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/verify-example.jpg" width={600} height={800} loading="lazy"
              alt={tx('ตัวอย่าง: ถือบัตรประชาชนไว้มือหนึ่ง และกระดาษเขียนรหัสไว้อีกมือ หน้าตรง เห็นหน้าและบัตรชัด', 'Example: ID card in one hand, the paper with the code in the other, facing the camera, face and card clear')} />
            <figcaption>{tx('ตัวอย่างรูปที่ถูกต้อง: หน้าตรง ถือบัตรมือหนึ่ง กระดาษรหัสอีกมือ (ใช้รหัสของคุณเอง ไม่ใช่ HS-0000)', 'A correct example: face the camera, card in one hand, code in the other (use your own code, not HS-0000)')}</figcaption>
          </figure></div>
        <label htmlFor="vselfie">{tx('รูปถ่ายคู่บัตรประชาชน', 'Selfie with ID card')} <em>*</em></label>
        <FilePick id="vselfie" accept="image/jpeg,image/png,image/webp" file={selfie} onFile={setSelfie} />
        {!partner && <>
        <div className="howto"><b>3. {kind === 'resale' ? tx('สัญญาเช่า', 'Lease contract') : house ? tx('หลักฐานความเป็นเจ้าของบ้าน', 'Proof of house ownership') : tx('หลักฐานความเป็นเจ้าของหอ', 'Proof of dorm ownership')}</b></div>
        <label htmlFor="vdoc">
          {kind === 'resale' ? <>{tx('สัญญาเช่า (ชื่อตรงกับบัตร)', 'Lease contract (name matches ID)')} <em>*</em></> : house ? tx('หลักฐานความเป็นเจ้าของ (บิลค่าไฟ หรือสำเนาโฉนด/ทะเบียนบ้าน) · ไม่บังคับ ได้ป้าย "ตรวจสอบที่พักแล้ว"', 'Proof of ownership (electricity bill, or a copy of the title deed / house registration) · optional, earns the "Property verified" badge') : tx('หลักฐานความเป็นเจ้าของ (บิลค่าไฟอาคาร หรือใบอนุญาตหอพัก) · ไม่บังคับ ได้ป้าย "ตรวจสอบที่พักแล้ว"', 'Proof of ownership (building electricity bill or dorm license) · optional, earns the "Dorm verified" badge')}
        </label>
        <FilePick id="vdoc" accept="image/jpeg,image/png,image/webp,application/pdf" file={doc} onFile={setDoc} pdf />
        </>}
        <p className="note">{tx('ทีมงานดูเองภายใน 24 ชม. · ระบบเก็บรูปและข้อมูลนี้แบบส่วนตัวไว้เป็นหลักฐานกันการโกง ผ่าน: เก็บตลอดที่บัญชียังใช้งาน · ไม่ผ่าน: ลบอัตโนมัติใน 90 วัน เปิดดูได้เฉพาะแอดมินและทุกครั้งถูกบันทึก', 'Reviewed by our team within 24 hours · these photos and details are stored privately as anti-fraud evidence. Approved: kept while your account is active · Rejected: deleted automatically within 90 days. Only admins can open them and every access is logged.')}</p>
        <label className="chk"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> <span>{tx('ยินยอมให้ INROOM เก็บรูปบัตร รูปคู่บัตร และข้อมูลนี้เพื่อยืนยันตัวตนและป้องกันการฉ้อโกง (อ่าน', 'I agree that INROOM may keep my ID photo, selfie and these details to verify my identity and prevent fraud (read the')} <a href="/privacy" target="_blank">{tx('นโยบายความเป็นส่วนตัว', 'Privacy policy')}</a>)</span></label>
        {err && <div className="err">{err}</div>}
        <button className="btn" disabled={busy || !code} onClick={submit} style={{ width: '100%', marginTop: 10 }}>{busy ? tx('กำลังส่ง...', 'Sending...') : !code ? tx('กำลังโหลดรหัส...', 'Loading code...') : tx('ส่งให้ทีมงานตรวจ', 'Submit for review')}</button>
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return <Suspense><VerifyForm /></Suspense>;
}
