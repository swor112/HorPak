import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import { getT } from '@/lib/i18n-server';
import { getServiceCategoriesSafe, getSettings } from '@/lib/public-cache';
import { must } from '@/lib/db';
import { fixed, fmtTimeL, place } from '@/lib/i18n';
import { activeCategories, catName, catOf, openPartnerServices, type ServiceKey } from '@/lib/services';
import Icon, { type IconName } from '@/components/site/Icon';
import PartnerPhotoEdit from '@/components/site/PartnerPhotoEdit';
import JoinForm, { type IdStatus } from './JoinForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t('สมัครเป็นพาร์ทเนอร์บริการเสริม · HorSure มหาสารคาม', 'Become a service partner · HorSure Maha Sarakham'), robots: { index: false } };
}

type Mine = { id: number; service: ServiceKey; name: string; zones: string[]; phone: string | null; line_id: string | null; price_text: string | null; active: boolean; applied_at: string | null;
  review_status: 'pending' | 'approved' | 'rejected'; reject_reason: string | null; shop_photo: string | null; work_photos: string[] | null };

/**
 * สมัครเป็นพาร์ทเนอร์บริการเสริม (หมวดที่แอดมินเปิดรับ)
 * ขั้นตอน: เข้าสู่ระบบ → เลือกบริการ + กรอกใบสมัคร → ยืนยันตัวตน (/verify?kind=partner) → แอดมินอนุมัติแล้วขึ้นหน้าเว็บ
 * แอดมินเปิด/ปิดรับสมัครได้ที่หน้าแอดมิน > บริการเสริม · เว็บไม่เก็บค่าบริการจากพาร์ทเนอร์
 */
export default async function JoinPage() {
  // อ่านตั้งค่า บัญชี หรือใบสมัครไม่ได้ → หน้า "ลองใหม่" (ไม่ใช่บอกว่าปิดรับสมัคร หรือให้กรอกใบสมัครซ้ำ)
  const [{ sb, user, profile, down }, { lang, t }, s, cats] = await Promise.all([getMe(), getT(), getSettings(), getServiceCategoriesSafe()]);
  if (down || (user && !profile)) throw new Error('account service unavailable');
  const closedZones = s.partner_zones_closed ?? [];
  const shown = activeCategories(cats);
  const openSvc = openPartnerServices(s, cats);
  const open = openSvc.length > 0;
  const mine = user ? ((must(await sb.rpc('my_service_partners')) ?? []) as Mine[]) : [];
  const status: string = profile?.verify_status ?? 'none';
  const banned = !!profile?.banned_at;
  const svc = (k: ServiceKey) => catName(catOf(cats, k), lang, k);
  // ใบสมัครที่ไม่ผ่าน สมัครบริการเดิมใหม่ได้
  const taken = mine.filter((m) => m.review_status !== 'rejected').map((m) => m.service);
  const canApply = openSvc.filter((k) => !taken.includes(k));
  const waiting = mine.some((m) => m.review_status === 'pending');
  const applied = mine.some((m) => m.review_status !== 'rejected');
  const needVerify = status !== 'approved' && status !== 'pending';
  const mineState = (m: Mine) => m.review_status === 'pending' ? { cls: 'lockp', l: needVerify ? t('รอคุณยืนยันตัวตน', 'Verify your identity next') : t('รอทีมงานตรวจ', 'Waiting for review') }
    : m.review_status === 'rejected' ? { cls: 'red', l: t('ไม่ผ่าน', 'Not approved') }
      : m.active ? { cls: 'ok', l: t('แสดงบนเว็บแล้ว', 'Listed') } : { cls: '', l: t('ทีมงานซ่อนไว้ชั่วคราว', 'Hidden by our team') };

  const steps: [IconName, 'done' | 'now' | '', string, string?][] = [
    ['user', user ? 'done' : 'now', t('เข้าสู่ระบบ', 'Log in')],
    ['edit', applied ? 'done' : user ? 'now' : '', t('เลือกบริการและกรอกใบสมัคร', 'Choose a service and fill in the application')],
    ['shield', status === 'approved' ? 'done' : applied ? 'now' : '', t('ยืนยันตัวตน', 'Verify identity'), t('(บัตรประชาชน + รูปคู่บัตร)', '(ID card + selfie)')],
    ['send', mine.some((m) => m.active) ? 'done' : waiting && status === 'approved' ? 'now' : '', t('ทีมงานตรวจสอบ', 'Team review'), t('แล้วเปิดแสดงที่หน้าบริการเสริม', 'then listed on the services page')],
  ];

  const form = <JoinForm services={canApply} cats={cats} closedZones={closedZones} phone={profile?.phone ?? ''} line={profile?.line_id ?? ''} idStatus={status as IdStatus} />;

  return (
    <div className="wrap form jp">
      <div className="jp-hero">
        <div>
          <h1>{lang === 'en' ? 'Become a service partner' : <><span>สมัครเป็นพาร์ทเนอร์</span><span>บริการเสริม</span></>}</h1>
          <p>{t('ร่วมเป็นพาร์ทเนอร์กับเรา เพื่อขยายโอกาสในการให้บริการและเติบโตไปด้วยกัน', 'Partner with us, reach more customers and grow together.')}</p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/partner-hero.webp" alt="" width={500} height={248} />
      </div>

      <ol className="jp-steps">
        {steps.map(([icon, st, label, sub], i) => (
          <li key={i} className={st} aria-current={st === 'now' ? 'step' : undefined}>
            <span className="jp-dot"><Icon name={st === 'done' ? 'check' : icon} size={20} /></span>
            <b>{i + 1}</b><span>{label}{sub && <small>{sub}</small>}</span>{st === 'done' && <span className="sr">{t('เสร็จแล้ว', 'done')}</span>}
          </li>
        ))}
      </ol>
      <p className="note jp-note">
        {t(`${shown.map((c) => c.th).join(' ')} ในมหาสารคาม · HorSure ไม่เก็บค่าสมัครหรือค่านายหน้า ลูกค้าติดต่อคุณโดยตรง · พาร์ทเนอร์ทุกรายต้องยืนยันตัวตนก่อนขึ้นหน้าเว็บ`,
          `${shown.map((c) => c.en || c.th).join(', ')} in Maha Sarakham. HorSure charges no sign-up fee or commission; customers contact you directly. Every partner verifies their identity before appearing on the site.`)}
      </p>

      {mine.length > 0 && (
        <div className="box">
          <h2>{t('ใบสมัครของคุณ', 'Your applications')}</h2>
          {mine.map((m) => (
            <div className="adm-row" key={m.id}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{m.name}</b> · {svc(m.service)} <span className={`pill ${mineState(m).cls}`}>{mineState(m).l}</span><br />
                <span className="note">{t('โซน', 'Zones')}: {m.zones.map((z) => place(lang, z)).join(', ')}{m.applied_at ? ` · ${t('สมัครเมื่อ', 'Applied')} ${fmtTimeL(lang, m.applied_at)}` : ''}</span>
                {m.review_status === 'rejected' && m.reject_reason && <div className="note" style={{ color: 'var(--ink)' }}>{t('เหตุผล', 'Reason')}: {m.reject_reason} · {t('แก้ไขแล้วสมัครใหม่ได้', 'You can fix it and apply again')}</div>}
                {user && !banned && m.review_status !== 'rejected' && (
                  <details className="join-more"><summary>{t('แก้ไขรูปร้าน', 'Edit photos')} ({(m.shop_photo ? 1 : 0) + (m.work_photos?.length ?? 0)})</summary>
                    <PartnerPhotoEdit id={m.id} name={m.name} shop={m.shop_photo} work={m.work_photos} folder={user.id} />
                  </details>)}
              </div>
            </div>
          ))}
          <p className="note">{t('อยากแก้ข้อมูลอื่นหรือหยุดรับงาน', 'Need to change other details or pause?')} <Link href="/support">{t('แจ้งทีมงาน', 'Tell our team')}</Link></p>
        </div>
      )}

      {waiting && !banned && needVerify && (
        <div className="box">
          <h2>{t('ขั้นต่อไป: ยืนยันตัวตน', 'Next: verify your identity')}</h2>
          {status === 'rejected' && <div className="alert red">{t('รอบที่แล้วไม่ผ่าน เพราะ', 'Last attempt was rejected because:')} {fixed(lang, profile?.verify_reason)}</div>}
          <p>{t('ใช้รูปหน้าบัตรประชาชน และรูปถ่ายคู่บัตรพร้อมรหัสที่ระบบให้ ทีมงานอนุมัติแล้วร้านของคุณขึ้นหน้าบริการเสริมทันที', 'Send a photo of your ID card and a selfie holding it with the code we give you. Once approved, you appear on the services page right away.')}</p>
          <Link className="btn" href="/verify?kind=partner" style={{ display: 'flex', justifyContent: 'center' }}>{t('ไปยืนยันตัวตน', 'Verify my identity')}</Link>
        </div>
      )}
      {waiting && status === 'pending' && <div className="alert lock-a">{t('ทีมงานกำลังตรวจใบสมัครและการยืนยันตัวตนของคุณ (ภายใน 24 ชม.)', 'We are reviewing your application and identity (within 24 h).')}</div>}

      {!open ? (
        <div className="alert">{t('ตอนนี้ปิดรับสมัครพาร์ทเนอร์ชั่วคราว', 'Partner sign-ups are closed for now.')} <Link href="/support">{t('สอบถามทีมงาน', 'Ask our team')}</Link></div>
      ) : !user ? (
        <Link className="btn" href="/login?next=/services/join" style={{ display: 'flex', justifyContent: 'center' }}>{t('เข้าสู่ระบบเพื่อสมัคร', 'Log in to apply')}</Link>
      ) : banned ? (
        <div className="alert red">{t('บัญชีของคุณถูกระงับ สมัครเป็นพาร์ทเนอร์ไม่ได้', 'Your account is suspended, so you cannot apply.')} <Link href="/support">{t('ติดต่อทีมงาน', 'Contact our team')}</Link></div>
      ) : canApply.length === 0 ? (
        mine.length ? null : <div className="alert">{t('ตอนนี้ไม่มีบริการที่เปิดรับสมัคร', 'No services are open for sign-up right now.')}</div>
      ) : applied ? (
        <details className="join-more"><summary>{t('สมัครบริการอื่นเพิ่ม', 'Apply for another service')}</summary>{form}</details>
      ) : form}
    </div>
  );
}
