import Link from 'next/link';
import { getMe } from '@/lib/supabase/server';
import { getT } from '@/lib/i18n-server';
import { getSettings } from '@/lib/public-cache';
import { fmtTimeL, place } from '@/lib/i18n';
import { SERVICES, SERVICE_KEYS, type ServiceKey } from '@/lib/services';
import { AREAS } from '@/lib/config';
import JoinForm from './JoinForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t('สมัครเป็นพาร์ทเนอร์บริการเสริม · หอชัวร์ มหาสารคาม', 'Become a service partner · HorSure Maha Sarakham'), robots: { index: false } };
}

type Mine = { id: number; service: ServiceKey; name: string; zones: string[]; phone: string | null; line_id: string | null; price_text: string | null; active: boolean; applied_at: string | null;
  review_status: 'pending' | 'approved' | 'rejected'; reject_reason: string | null };

/**
 * สมัครเป็นพาร์ทเนอร์บริการเสริม (รับย้ายหอ / ทำความสะอาด / ซักผ้า)
 * ขั้นตอน: เข้าสู่ระบบ → ยืนยันตัวตน (/verify?kind=partner) → กรอกใบสมัคร → แอดมินตรวจแล้วเปิดแสดง
 * แอดมินเปิด/ปิดรับสมัครได้ที่หน้าแอดมิน > บริการเสริม · เว็บไม่เก็บค่าบริการจากพาร์ทเนอร์
 */
export default async function JoinPage() {
  const [{ sb, user, profile }, { lang, t }, s] = await Promise.all([getMe(), getT(), getSettings().catch(() => null)]);
  const closedSvc = s?.partner_services_closed ?? [];
  const closedZones = s?.partner_zones_closed ?? [];
  const openSvc = SERVICE_KEYS.filter((k) => !closedSvc.includes(k));
  const anyZone = Object.values(AREAS).some((a) => (a.z as readonly string[]).some((z) => !closedZones.includes(z)));
  const open = !!s?.partner_signup_open && openSvc.length > 0 && anyZone;
  const mine = user ? (((await sb.rpc('my_service_partners')).data ?? []) as Mine[]) : [];
  const status: string = profile?.verify_status ?? 'none';
  const banned = !!profile?.banned_at;
  const svc = (k: ServiceKey) => (lang === 'en' ? SERVICES[k].en : SERVICES[k].th);
  // ใบสมัครที่ไม่ผ่าน สมัครบริการเดิมใหม่ได้
  const taken = mine.filter((m) => m.review_status !== 'rejected').map((m) => m.service);
  const canApply = openSvc.filter((k) => !taken.includes(k));
  const mineState = (m: Mine) => m.review_status === 'pending' ? { cls: 'lockp', l: t('รอทีมงานตรวจ', 'Waiting for review') }
    : m.review_status === 'rejected' ? { cls: 'red', l: t('ไม่ผ่าน', 'Not approved') }
      : m.active ? { cls: 'ok', l: t('แสดงบนเว็บแล้ว', 'Listed') } : { cls: '', l: t('ทีมงานซ่อนไว้ชั่วคราว', 'Hidden by our team') };

  return (
    <div className="wrap form" style={{ maxWidth: 640 }}>
      <h1>{t('สมัครเป็นพาร์ทเนอร์บริการเสริม', 'Become a service partner')}</h1>
      <p className="note" style={{ marginBottom: 14 }}>
        {t('รับย้ายหอ ทำความสะอาดห้อง หรือรับซักผ้า ในมหาสารคาม · หอชัวร์ไม่เก็บค่าสมัครหรือค่านายหน้า ลูกค้าติดต่อคุณโดยตรง · พาร์ทเนอร์ทุกรายต้องยืนยันตัวตนก่อนขึ้นหน้าเว็บ',
          'Moving, room cleaning or laundry in Maha Sarakham. HorSure charges no sign-up fee or commission; customers contact you directly. Every partner verifies their identity before appearing on the site.')}
      </p>

      <ol className="join-steps">
        <li className={user ? 'done' : 'now'}>{t('เข้าสู่ระบบ', 'Log in')}</li>
        <li className={status === 'approved' ? 'done' : user ? 'now' : ''}>{t('ยืนยันตัวตน (บัตรประชาชน + รูปคู่บัตร)', 'Verify your identity (ID card + selfie)')}</li>
        <li className={mine.length ? 'done' : status === 'approved' ? 'now' : ''}>{t('กรอกใบสมัคร', 'Fill in the application')}</li>
        <li className={mine.some((m) => m.active) ? 'done' : mine.some((m) => m.review_status === 'pending') ? 'now' : ''}>{t('ทีมงานตรวจแล้วเปิดแสดงที่หน้าบริการเสริม', 'Our team reviews it and lists you on the services page')}</li>
      </ol>

      {mine.length > 0 && (
        <div className="box">
          <h2>{t('ใบสมัครของคุณ', 'Your applications')}</h2>
          {mine.map((m) => (
            <div className="adm-row" key={m.id}>
              <div>
                <b>{m.name}</b> · {svc(m.service)} <span className={`pill ${mineState(m).cls}`}>{mineState(m).l}</span><br />
                <span className="note">{t('โซน', 'Zones')}: {m.zones.map((z) => place(lang, z)).join(', ')}{m.applied_at ? ` · ${t('สมัครเมื่อ', 'Applied')} ${fmtTimeL(lang, m.applied_at)}` : ''}</span>
                {m.review_status === 'rejected' && m.reject_reason && <div className="note" style={{ color: 'var(--ink)' }}>{t('เหตุผล', 'Reason')}: {m.reject_reason} · {t('แก้ไขแล้วสมัครใหม่ได้', 'You can fix it and apply again')}</div>}
              </div>
            </div>
          ))}
          <p className="note">{t('อยากแก้ข้อมูลหรือหยุดรับงาน', 'Need to change details or pause?')} <Link href="/support">{t('แจ้งทีมงาน', 'Tell our team')}</Link></p>
        </div>
      )}

      {!open ? (
        <div className="alert">{t('ตอนนี้ปิดรับสมัครพาร์ทเนอร์ชั่วคราว', 'Partner sign-ups are closed for now.')} <Link href="/support">{t('สอบถามทีมงาน', 'Ask our team')}</Link></div>
      ) : !user ? (
        <Link className="btn" href="/login?next=/services/join" style={{ display: 'flex', justifyContent: 'center' }}>{t('เข้าสู่ระบบเพื่อสมัคร', 'Log in to apply')}</Link>
      ) : banned ? (
        <div className="alert red">{t('บัญชีของคุณถูกระงับ สมัครเป็นพาร์ทเนอร์ไม่ได้', 'Your account is suspended, so you cannot apply.')} <Link href="/support">{t('ติดต่อทีมงาน', 'Contact our team')}</Link></div>
      ) : status === 'pending' ? (
        <div className="alert lock-a">{t('ทีมงานกำลังตรวจการยืนยันตัวตนของคุณ (ภายใน 24 ชม.) · ผ่านแล้วกลับมากรอกใบสมัครที่หน้านี้', 'We are reviewing your identity (within 24 h). Come back here to apply once it is approved.')}</div>
      ) : status !== 'approved' ? (
        <div className="box">
          <p>{t('ขั้นแรก ยืนยันตัวตนกับทีมงานก่อน ใช้รูปหน้าบัตรประชาชน และรูปถ่ายคู่บัตรพร้อมรหัสที่ระบบให้', 'First, verify your identity: a photo of your ID card and a selfie holding it with the code we give you.')}</p>
          <Link className="btn" href="/verify?kind=partner" style={{ display: 'flex', justifyContent: 'center' }}>{t('ไปยืนยันตัวตน', 'Verify my identity')}</Link>
        </div>
      ) : canApply.length === 0 ? (
        mine.length ? null : <div className="alert">{t('ตอนนี้ไม่มีบริการที่เปิดรับสมัคร', 'No services are open for sign-up right now.')}</div>
      ) : (
        <JoinForm services={canApply} closedZones={closedZones} phone={profile?.phone ?? ''} line={profile?.line_id ?? ''} />
      )}
    </div>
  );
}
