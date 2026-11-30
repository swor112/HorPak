-- =====================================================================
-- ล็อกอินด้วย Google + เชื่อม LINE สำหรับคนลงประกาศ + แจ้งเตือนทาง LINE
-- และเก็บข้อมูลยืนยันตัวตนทุกรายการไว้ถาวรจนกว่าแอดมินจะลบ
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) บัญชี Google: ใช้ชื่อจาก Google เป็นชื่อเล่นเริ่มต้น (แก้ได้ในหน้าข้อมูลบัญชี)
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  t text := m->>'account_type';
begin
  insert into public.profiles (id, account_type, nickname, phone, line_id, dorm_name)
  values (
    new.id,
    case when t in ('seeker', 'owner', 'resale') then t end,
    nullif(left(trim(coalesce(m->>'nickname', m->>'full_name', m->>'name')), 120), ''),
    nullif(left(regexp_replace(coalesce(m->>'phone', ''), '[^0-9+]', '', 'g'), 20), ''),
    nullif(left(trim(m->>'line_id'), 50), ''),
    case when t = 'owner' then nullif(left(trim(m->>'dorm_name'), 120), '') end
  )
  on conflict do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 2) เชื่อม LINE (ตั้งค่าได้ทาง Edge Function "line" เท่านั้น ผู้ใช้แก้เองไม่ได้)
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists line_user_id text unique;
alter table public.profiles add column if not exists line_linked_at timestamptz;
alter table public.profiles add column if not exists line_friend boolean not null default false;
alter table public.profiles add constraint profiles_line_user_id_fmt check (line_user_id is null or line_user_id ~ '^U[0-9a-f]{32}$');

create or replace function public.guard_profile_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() and current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role
       or new.verify_status is distinct from old.verify_status
       or new.verified_name is distinct from old.verified_name
       or new.verify_reason is distinct from old.verify_reason
       or new.bill_until is distinct from old.bill_until
       or new.verify_code is distinct from old.verify_code
       or new.verify_code_at is distinct from old.verify_code_at
       or new.banned_at is distinct from old.banned_at
       or new.ban_reason is distinct from old.ban_reason
       or new.banned_by is distinct from old.banned_by
       or new.line_user_id is distinct from old.line_user_id
       or new.line_linked_at is distinct from old.line_linked_at
       or new.line_friend is distinct from old.line_friend
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at then
      raise exception 'ไม่มีสิทธิ์แก้ไขข้อมูลนี้';
    end if;
  end if;
  return new;
end $$;

-- ยกเลิกการเชื่อม LINE ด้วยตัวเอง
create or replace function public.unlink_line()
returns void language sql security definer set search_path = '' as $$
  update public.profiles set line_user_id = null, line_linked_at = null, line_friend = false where id = auth.uid();
$$;
revoke execute on function public.unlink_line() from public, anon;
grant execute on function public.unlink_line() to authenticated;

-- ---------------------------------------------------------------------
-- 3) ประวัติการส่ง LINE (ใช้นับโควตาและตรวจย้อนหลัง)
-- ---------------------------------------------------------------------
create table public.line_messages (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('request', 'admin')),
  user_id uuid references public.profiles (id) on delete set null,
  request_id bigint references public.requests (id) on delete set null,
  admin_id uuid references public.profiles (id) on delete set null,
  body text not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  error text,
  created_at timestamptz not null default now()
);
create index on public.line_messages (created_at);
alter table public.line_messages enable row level security;
create policy "line msgs: admin read" on public.line_messages for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- 4) มีคนขอห้อง → แจ้งเจ้าของประกาศทาง LINE (ถ้าเชื่อมไว้) ผ่าน Edge Function "line"
-- ---------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'line_notify_key', 'ใช้เรียก Edge Function line จากฐานข้อมูล')
where not exists (select 1 from vault.secrets where name = 'line_notify_key');

create or replace function public.line_key_ok(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_key, '') <> '' and p_key = (select decrypted_secret from vault.decrypted_secrets where name = 'line_notify_key' limit 1);
$$;
revoke execute on function public.line_key_ok(text) from public, anon, authenticated;
grant execute on function public.line_key_ok(text) to service_role;

create or replace function public.notify_owner_line()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_line text;
begin
  select pr.line_user_id into owner_line
  from public.rooms ro join public.posts po on po.id = ro.post_id join public.profiles pr on pr.id = po.owner_id
  where ro.id = new.room_id;
  if owner_line is null then return new; end if;
  -- ส่งแบบไม่รอผล ถ้าส่งไม่สำเร็จ คำขอยังสร้างได้ตามปกติ
  begin
    perform net.http_post(
      url := 'https://nlzxexjbkdphovlnnwso.supabase.co/functions/v1/line',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-line-key', (select decrypted_secret from vault.decrypted_secrets where name = 'line_notify_key')),
      body := jsonb_build_object('action', 'notify_request', 'request_id', new.id),
      timeout_milliseconds := 10000);
  exception when others then null;
  end;
  return new;
end $$;
revoke execute on function public.notify_owner_line() from public, anon, authenticated;
create trigger requests_notify_line after insert on public.requests for each row execute function public.notify_owner_line();

-- ---------------------------------------------------------------------
-- 5) เก็บข้อมูลยืนยันตัวตนทุกรายการ (ผ่านและไม่ผ่าน) ไว้ถาวร จนกว่าแอดมินจะลบเอง
--    ระบบลบอัตโนมัติเหลือแค่สลิป 180 วัน
-- ---------------------------------------------------------------------
create or replace function public.pdpa_due_files()
returns table (bucket text, path text, ref_kind text, ref_id bigint)
language sql stable security definer set search_path = '' as $$
  select 'slips', p.slip_path, 'slip', p.id from public.payments p
    where p.slip_purged_at is null and p.status <> 'pending' and p.reviewed_at < now() - interval '180 days'
      and not exists (select 1 from public.disputes d where d.payment_id = p.id and d.status in ('open', 'investigating'));
$$;
