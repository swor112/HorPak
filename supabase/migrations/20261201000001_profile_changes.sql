-- =====================================================================
-- แก้ไขข้อมูลบัญชี: ผู้ใช้แก้ชื่อเล่น เบอร์ LINE ชื่อหอ ประเภทบัญชีเองได้ · แอดมินแก้ได้ทุกช่องรวมชื่อตามบัตร
-- ทุกการเปลี่ยนถูกบันทึก (ใครแก้ ค่าเดิม → ค่าใหม่) ไว้เป็นหลักฐาน เช่น กรณีเปลี่ยนเบอร์หลังผ่านการยืนยันตัวตน
-- =====================================================================
create table public.profile_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  changed_by uuid references public.profiles (id) on delete set null,
  field text not null,
  old_value text,
  new_value text,
  at timestamptz not null default now()
);
create index on public.profile_changes (user_id, at);
alter table public.profile_changes enable row level security;
create policy "profile changes: admin read" on public.profile_changes for select to authenticated using ((select public.is_admin()));

-- ตรวจรูปแบบก่อนบันทึก (ทั้งผู้ใช้และแอดมิน)
create or replace function public.check_profile_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- เก็บเบอร์เป็นตัวเลขล้วน (ผู้ใช้พิมพ์ขีดหรือเว้นวรรคมาได้)
  if new.phone is not null then new.phone := nullif(regexp_replace(new.phone, '[^0-9]', '', 'g'), ''); end if;
  if new.phone is distinct from old.phone and new.phone is not null and new.phone !~ '^0[0-9]{8,9}$' then
    raise exception 'เบอร์โทรต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0';
  end if;
  if new.nickname is distinct from old.nickname and coalesce(length(trim(new.nickname)), 0) not between 1 and 120 then
    raise exception 'ชื่อต้องมี 1–120 ตัวอักษร';
  end if;
  if new.line_id is distinct from old.line_id and coalesce(length(trim(new.line_id)), 0) not between 1 and 50 then
    raise exception 'LINE ID ต้องมี 1–50 ตัวอักษร';
  end if;
  if new.dorm_name is distinct from old.dorm_name and length(coalesce(new.dorm_name, '')) > 120 then
    raise exception 'ชื่อหอยาวเกิน 120 ตัวอักษร';
  end if;
  if new.verified_name is distinct from old.verified_name and new.verified_name is not null and length(trim(new.verified_name)) not between 1 and 120 then
    raise exception 'ชื่อตามบัตรต้องมี 1–120 ตัวอักษร';
  end if;
  return new;
end $$;
create trigger profiles_check_fields before update on public.profiles for each row execute function public.check_profile_fields();

create or replace function public.log_profile_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare f text; o text; n text;
begin
  foreach f in array array['nickname', 'phone', 'line_id', 'dorm_name', 'account_type', 'verified_name'] loop
    o := to_jsonb(old) ->> f; n := to_jsonb(new) ->> f;
    if o is distinct from n then
      insert into public.profile_changes (user_id, changed_by, field, old_value, new_value) values (new.id, auth.uid(), f, o, n);
    end if;
  end loop;
  -- แอดมินแก้ชื่อตามบัตร → ชื่อผู้ลงประกาศในทุกประกาศของคนนี้เปลี่ยนตาม
  if new.verified_name is distinct from old.verified_name and new.verified_name is not null then
    update public.posts set poster_name = new.verified_name where owner_id = new.id;
  end if;
  return new;
end $$;
revoke execute on function public.log_profile_change() from public, anon, authenticated;
create trigger profiles_log_change after update on public.profiles for each row execute function public.log_profile_change();
