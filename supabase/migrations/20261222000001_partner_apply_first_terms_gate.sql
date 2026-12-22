-- =====================================================================
-- 1) พาร์ทเนอร์: เลือกบริการและกรอกใบสมัครก่อน แล้วค่อยยืนยันตัวตน
--    เดิมต้องผ่านการยืนยันตัวตนก่อนถึงเห็นช่องเลือกบริการ แอดมินอนุมัติบัตรแล้วจึงไม่มีใบสมัครให้แสดง
--    ตอนนี้แอดมินอนุมัติตัวตน (kind = partner) = อนุมัติใบสมัครที่ส่งมาพร้อมกัน ขึ้นหน้า /services ทันที
-- 2) ยอมรับเงื่อนไข + วันเกิด ครั้งแรกที่เข้าใช้ ทุกบัญชี
--    อายุไม่ถึง 20 ปีบริบูรณ์ ต้องยืนยันว่าผู้ปกครองยินยอมแล้ว · ยังไม่ยอมรับ = จอง ลงประกาศ สมัคร ยืนยันตัวตนไม่ได้
-- =====================================================================

-- ---------- 1) พาร์ทเนอร์ ----------
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.apply_service_partner(text,text,text,text,text[],text,text,boolean)'::regprocedure);
  n := replace(d, 'if not public.partner_owner_verified(uid) then raise exception ''ยืนยันตัวตนให้ผ่านก่อนสมัครเป็นพาร์ทเนอร์''; end if;', '');
  if n = d then raise exception 'apply_service_partner: ไม่พบบรรทัดที่ต้องแก้'; end if;
  execute n;

  d := pg_get_functiondef('public.submit_verification(text,text,text,text,text,text,text,text)'::regprocedure);
  n := replace(d, 'if p_kind = ''partner'' then p_doc_path := null; end if;',
    'if p_kind = ''partner'' then
    p_doc_path := null;
    if not exists (select 1 from public.service_partners where owner_id = uid and review_status = ''pending'') then
      raise exception ''เลือกบริการและส่งใบสมัครพาร์ทเนอร์ก่อน แล้วค่อยยืนยันตัวตน'';
    end if;
  end if;');
  if n = d then raise exception 'submit_verification: ไม่พบบรรทัดที่ต้องแก้'; end if;
  execute n;
end $$;

create or replace function public.admin_review_verification(p_id bigint, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare v public.verifications; sp record;
begin
  if not public.is_admin() then perform public.log_security('admin_denied', jsonb_build_object('fn', 'admin_review_verification')); raise exception 'เฉพาะแอดมิน'; end if;
  select * into v from public.verifications where id = p_id and status = 'pending' for update;
  if not found then raise exception 'ไม่พบรายการที่รอตรวจ'; end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'กรุณาระบุเหตุผล'; end if;
  update public.verifications set status = case when p_approve then 'approved' else 'rejected' end,
    reason = p_reason, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  update public.profiles set
    verify_status = case when p_approve then 'approved' else 'rejected' end,
    verified_name = case when p_approve then v.full_name else verified_name end,
    verify_reason = case when p_approve then null else p_reason end
  where id = v.user_id;
  perform public.log_admin(case when p_approve then 'verify_approve' else 'verify_reject' end, v.user_id::text,
    jsonb_build_object('verification_id', p_id, 'reason', p_reason));
  -- เฉพาะใบสมัครที่ส่งมาก่อนบัตร (แอดมินเห็นในหน้าตรวจตัวตนแล้ว) · ใบที่ส่งทีหลังตรวจแยกที่แท็บบริการเสริม
  if p_approve and v.kind = 'partner' then
    for sp in select id from public.service_partners
      where owner_id = v.user_id and review_status = 'pending' and consent_at is not null and applied_at <= v.submitted_at order by id
    loop
      perform public.admin_review_service_partner(sp.id, 'approve', null);
    end loop;
  end if;
end $function$;

create or replace function public.notif_on_verification()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'approved' and new.kind = 'partner' then
    perform public.notify(new.user_id, 'system', 'ยืนยันตัวตนผ่านแล้ว', 'ดูสถานะใบสมัครพาร์ทเนอร์ของคุณ', '/services/join');
  elsif new.status = 'approved' then
    perform public.notify(new.user_id, 'system', 'ยืนยันตัวตนผ่านแล้ว', 'ลงประกาศได้เลย ลงฟรี ไม่มีค่าบริการ', '/post/new');
  elsif new.status = 'rejected' then
    perform public.notify(new.user_id, 'system', 'ยืนยันตัวตนไม่ผ่าน', coalesce(new.reason, 'ส่งใหม่ได้ที่หน้ายืนยันตัวตน'), '/verify?kind=' || new.kind);
  end if;
  return new;
end $function$;

-- ---------- 2) เงื่อนไข + อายุ ----------
alter table public.profiles
  add column if not exists birth_date date,
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists guardian_consent_at timestamptz;
comment on column public.profiles.guardian_consent_at is 'เวลาที่ผู้ใช้อายุไม่ถึง 20 ปียืนยันว่าผู้ปกครองยินยอมแล้ว';

-- ผู้ใช้แก้สามช่องนี้ตรง ๆ ไม่ได้ ต้องผ่าน accept_terms
create or replace function public.guard_profile_terms()
returns trigger language plpgsql set search_path to '' as $function$
begin
  if current_user in ('authenticated', 'anon') and (new.birth_date is distinct from old.birth_date
     or new.terms_accepted_at is distinct from old.terms_accepted_at
     or new.guardian_consent_at is distinct from old.guardian_consent_at) then
    raise exception 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้';
  end if;
  return new;
end $function$;
drop trigger if exists profiles_guard_terms on public.profiles;
create trigger profiles_guard_terms before update on public.profiles for each row execute function public.guard_profile_terms();

create or replace function public.accept_terms(p_birth date, p_accept boolean, p_guardian boolean default false)
returns void language plpgsql security definer set search_path to '' as $function$
declare uid uuid := auth.uid(); today date := (now() at time zone 'Asia/Bangkok')::date; age int; done timestamptz;
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  select terms_accepted_at into done from public.profiles where id = uid for update;
  if not found then raise exception 'ไม่พบบัญชีนี้'; end if;
  if done is not null then return; end if;
  if not coalesce(p_accept, false) then raise exception 'ต้องยอมรับเงื่อนไขการใช้งานก่อน'; end if;
  if p_birth is null or p_birth > today or p_birth < today - interval '120 years' then raise exception 'วันเกิดไม่ถูกต้อง'; end if;
  age := extract(year from age(today, p_birth))::int;
  if age < 10 then raise exception 'อายุไม่ถึง 10 ปี สมัครใช้งานเองไม่ได้ ตรวจวันเกิดอีกครั้ง'; end if;
  if age < 20 and not coalesce(p_guardian, false) then raise exception 'อายุไม่ถึง 20 ปีบริบูรณ์ ต้องได้รับความยินยอมจากผู้ปกครองก่อน'; end if;
  update public.profiles set birth_date = p_birth, terms_accepted_at = now(),
    guardian_consent_at = case when age < 20 then now() end where id = uid;
end $function$;
revoke all on function public.accept_terms(date, boolean, boolean) from public, anon;
grant execute on function public.accept_terms(date, boolean, boolean) to authenticated;

-- กันคนข้ามหน้าต่างไปยิง API ตรง
create or replace function public.guard_terms_accepted()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is not null and exists (select 1 from public.profiles where id = auth.uid() and terms_accepted_at is null) then
    raise exception 'กรุณายอมรับเงื่อนไขการใช้งานและระบุวันเกิดก่อน (โหลดหน้าเว็บใหม่)';
  end if;
  return new;
end $function$;
revoke all on function public.guard_terms_accepted() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['requests', 'posts', 'verifications', 'service_partners'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_terms', t);
    execute format('create trigger %I before insert on public.%I for each row execute function public.guard_terms_accepted()', t || '_terms', t);
  end loop;
end $$;
