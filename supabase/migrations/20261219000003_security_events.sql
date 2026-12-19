-- =====================================================================
-- ตรวจความปลอดภัย 2026-12-19 (ส่วนที่ 3/3): บันทึกเหตุการณ์ความปลอดภัย + ตัวนับจำกัดจำนวนแบบใช้ร่วม
--
-- security_events: เหตุการณ์ที่ควรรู้ (คนที่ไม่ใช่แอดมินเรียก admin_*, โดนจำกัดจำนวน ฯลฯ) อ่านได้เฉพาะแอดมิน
-- log_security(kind, detail): เขียน 2 ที่
--   1. server log ของ Postgres (raise log) → อยู่รอดแม้ transaction ถูก rollback
--      ดูได้ที่ Supabase Dashboard → Logs → Postgres ค้นคำ "security_event"
--   2. ตาราง security_events → อยู่เฉพาะเมื่อ transaction สำเร็จ
-- ข้อจำกัด (ตั้งใจ): การปฏิเสธสิทธิ์ใน admin_* ต้อง raise exception ต่อ (หน้าเว็บต้องเห็น error
--   และแอดมินที่ยังไม่ยืนยัน 2 ชั้นต้องได้ข้อความเดิม) แถวในตารางจึงถูก rollback ไปด้วย
--   เหตุการณ์นี้จึงเหลือเฉพาะใน server log · Postgres ไม่มี autonomous transaction ในตัว
--   (dblink/pg_background ต้องเก็บรหัสผ่านฐานข้อมูลไว้ในฐาน ไม่คุ้มความเสี่ยง)
--   เหตุการณ์ที่ไม่ raise (rate_hit คืน false) อยู่ในตารางครบ
-- ไม่เก็บ PII: เก็บ user_id, ชื่อฟังก์ชัน, ระดับ aal, key ของตัวนับ ไม่เก็บข้อความ/เบอร์/อีเมล
--
-- rate_hit(key, max, window): ตัวนับแบบ fixed window ใช้ร่วมกันได้ (เช่น edge function slip ที่เสียเงินต่อครั้ง)
--   คืน true = ยังไม่เกิน · false = เกินแล้ว (ไม่ raise ให้ผู้เรียกตัดสินเอง) · ให้ service_role เท่านั้น
--   upsert บน primary key จึงไม่มี race (นับพร้อมกันกี่คำขอก็ได้ค่าถูก)
--   fixed window: ช่วงรอยต่อหน้าต่างอาจผ่านได้สูงสุด 2×max ในเวลาสั้นๆ ยอมรับได้สำหรับกันสแปม
--
-- admin_* ทุกตัว: ก่อน raise 'เฉพาะแอดมิน' เรียก log_security('admin_denied', {fn})
--   ทำด้วยการแทนข้อความในนิยามฟังก์ชันปัจจุบัน (ไม่ต้องคัดลอกฟังก์ชัน 30 ตัว) และตรวจว่าครบทุกตัว
--   ถ้า migration ใหม่ create or replace admin_* ต้องใส่บรรทัดนี้เอง (rules_test [94] จะ FAIL ถ้าลืม)
--
-- แอดมินแก้ข้อมูลตรงผ่าน API (ไม่ผ่าน RPC ที่มี log อยู่แล้ว): บันทึก admin_log ด้วย trigger
--   blocked_terms ทุกครั้ง · posts/rooms/post_photos เฉพาะเมื่อแก้ประกาศของคนอื่น (เก็บแค่ชื่อคอลัมน์ ไม่เก็บค่า)
--   (แก้ profiles มี profile_changes บันทึกผู้แก้อยู่แล้ว)
-- =====================================================================

create table if not exists public.security_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind ~ '^[a-z_]{3,40}$'),
  user_id uuid,
  detail jsonb not null default '{}'::jsonb check (pg_column_size(detail) <= 2000)
);
create index if not exists security_events_at_idx on public.security_events (at desc);
create index if not exists security_events_kind_at_idx on public.security_events (kind, at desc);
alter table public.security_events enable row level security;
revoke all on public.security_events from public, anon, authenticated;
grant select on public.security_events to authenticated;
drop policy if exists "security_events: admin read" on public.security_events;
create policy "security_events: admin read" on public.security_events for select to authenticated
  using ((select public.is_admin()));

create or replace function public.log_security(p_kind text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); d jsonb := coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('aal', auth.jwt() ->> 'aal');
begin
  raise log 'security_event %', jsonb_build_object('kind', p_kind, 'user_id', uid, 'detail', d)::text;
  -- บันทึกไม่สำเร็จต้องไม่ทำให้ error เดิมของผู้เรียกเปลี่ยนไป
  begin
    insert into public.security_events (kind, user_id, detail) values (p_kind, uid, d);
  exception when others then
    raise log 'security_event insert failed: %', sqlstate;
  end;
end $$;
revoke execute on function public.log_security(text, jsonb) from public, anon, authenticated;
grant execute on function public.log_security(text, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- ตัวนับจำกัดจำนวน
-- ---------------------------------------------------------------------
create table if not exists public.rate_limits (
  key text not null check (length(key) between 1 and 200),
  window_start timestamptz not null,
  expires_at timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
create index if not exists rate_limits_expires_idx on public.rate_limits (expires_at);
alter table public.rate_limits enable row level security;   -- ไม่มี policy: เข้าได้ผ่าน rate_hit() เท่านั้น
revoke all on public.rate_limits from public, anon, authenticated;

create or replace function public.rate_hit(p_key text, p_max int, p_window interval)
returns boolean language plpgsql security definer set search_path = '' as $$
declare w numeric; ws timestamptz; n int;
begin
  if coalesce(length(p_key), 0) not between 1 and 200 then raise exception 'rate_hit: key ไม่ถูกต้อง'; end if;
  if p_max is null or p_max < 1 then raise exception 'rate_hit: max ต้องมากกว่า 0'; end if;
  if p_window is null or p_window < interval '1 second' or p_window > interval '31 days' then
    raise exception 'rate_hit: window ต้องอยู่ระหว่าง 1 วินาที ถึง 31 วัน';
  end if;
  w := extract(epoch from p_window);
  ws := to_timestamp(floor(extract(epoch from now()) / w) * w);
  insert into public.rate_limits as rl (key, window_start, expires_at, hits) values (p_key, ws, ws + p_window, 1)
  on conflict (key, window_start) do update set hits = rl.hits + 1
  returning hits into n;
  if n > p_max then
    -- บันทึกครั้งแรกที่เกินของหน้าต่างนี้ครั้งเดียว ไม่ให้ตาราง log โตตามการยิงรัว
    if n = p_max + 1 then
      perform public.log_security('rate_limited', jsonb_build_object('key', p_key, 'max', p_max, 'window', p_window::text));
    end if;
    return false;
  end if;
  return true;
end $$;
revoke execute on function public.rate_hit(text, int, interval) from public, anon, authenticated;
grant execute on function public.rate_hit(text, int, interval) to service_role;

-- ล้างข้อมูลเก่าทุกวัน 03:23 UTC: ตัวนับที่หมดหน้าต่างแล้ว · เหตุการณ์เก่ากว่า 180 วัน
select cron.schedule('horpak-security-cleanup', '23 3 * * *',
  $$delete from public.rate_limits where expires_at < now(); delete from public.security_events where at < now() - interval '180 days'$$);

-- ---------------------------------------------------------------------
-- admin_* : บันทึกการถูกปฏิเสธสิทธิ์ก่อน raise
-- ---------------------------------------------------------------------
do $$
declare f record; def text; total int := 0; done int := 0;
  pat constant text := 'if not public.is_admin() then raise exception';
begin
  for f in select p.oid, p.proname, p.prosrc from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%' and p.proname <> 'admin_file_logged' loop
    total := total + 1;
    if position('log_security(''admin_denied''' in f.prosrc) > 0 then done := done + 1; continue; end if;   -- รันซ้ำ
    if position(pat in f.prosrc) = 0 then raise exception 'migration: % ไม่มีบรรทัดตรวจแอดมินแบบมาตรฐาน', f.proname; end if;
    def := replace(pg_get_functiondef(f.oid), pat,
      format('if not public.is_admin() then perform public.log_security(''admin_denied'', jsonb_build_object(''fn'', %L)); raise exception', f.proname));
    execute def;
    done := done + 1;
  end loop;
  if done <> total or total = 0 then raise exception 'migration: ใส่ log ได้ % จาก % ฟังก์ชัน', done, total; end if;
end $$;

-- ---------------------------------------------------------------------
-- แอดมินแก้ข้อมูลตรงผ่าน API
-- ---------------------------------------------------------------------
create or replace function public.audit_admin_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n jsonb; o jsonb; pid bigint; owner uuid; cols text[];
  skip text[];
begin
  if uid is null or not public.is_admin() then return null; end if;
  n := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;

  if tg_table_name = 'blocked_terms' then
    perform public.log_admin('direct_blocked_terms_' || lower(tg_op), coalesce(n, o) ->> 'id',
      jsonb_build_object('term', coalesce(n, o) ->> 'term', 'kind', coalesce(n, o) ->> 'kind', 'active', coalesce(n, o) -> 'active'));
    return null;
  end if;

  pid := case when tg_table_name = 'posts' then (coalesce(n, o) ->> 'id')::bigint else (coalesce(n, o) ->> 'post_id')::bigint end;
  select p.owner_id into owner from public.posts p where p.id = pid;
  -- ประกาศของตัวเอง / ประกาศถูกลบไปแล้ว (cascade จาก admin_delete_post ซึ่งบันทึก post_delete เอง)
  if owner is null or owner = uid then return null; end if;

  -- คอลัมน์ที่ RPC ของแอดมิน/ระบบเปลี่ยนและบันทึกเองอยู่แล้ว ไม่นับเป็นการแก้เนื้อหา
  skip := case tg_table_name
    when 'posts' then array['status', 'admin_hidden', 'admin_reason', 'admin_hidden_by_ban', 'hidden_at', 'resale_paid', 'poster_name', 'has_document']
    when 'rooms' then array['status', 'reserved_at']
    else array[]::text[] end;
  select coalesce(array_agg(k order by k), '{}') into cols
  from (select k from jsonb_object_keys(coalesce(n, o)) k
        where (n -> k) is distinct from (o -> k) and k <> all (skip)) x;
  if cols = '{}' then return null; end if;

  perform public.log_admin('direct_' || tg_table_name || '_' || lower(tg_op), coalesce(n, o) ->> 'id',
    jsonb_build_object('post_id', pid, 'owner_id', owner, 'cols', to_jsonb(cols)));
  return null;
end $$;
revoke execute on function public.audit_admin_write() from public, anon, authenticated;

drop trigger if exists blocked_terms_audit on public.blocked_terms;
create trigger blocked_terms_audit after insert or update or delete on public.blocked_terms
  for each row execute function public.audit_admin_write();
drop trigger if exists posts_admin_audit on public.posts;
create trigger posts_admin_audit after update on public.posts
  for each row execute function public.audit_admin_write();
drop trigger if exists rooms_admin_audit on public.rooms;
create trigger rooms_admin_audit after insert or update or delete on public.rooms
  for each row execute function public.audit_admin_write();
drop trigger if exists photos_admin_audit on public.post_photos;
create trigger photos_admin_audit after insert or delete on public.post_photos
  for each row execute function public.audit_admin_write();
