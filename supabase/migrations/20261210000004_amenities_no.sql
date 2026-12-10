-- ผู้ลงประกาศระบุได้ว่า "ไม่มี" สิ่งอำนวยความสะดวกอะไรบ้าง (✗) นอกจาก "มี" (✓)
-- รายการที่ไม่ติ๊กทั้งสองแบบ = ไม่ระบุ
alter table public.posts add column if not exists amenities_no text[] not null default '{}';

create or replace function public.guard_post_amenities()
returns trigger language plpgsql set search_path = '' as $$
declare bad text;
begin
  if new.amenities is distinct from coalesce(old.amenities, '{}')
     or new.amenities_no is distinct from coalesce(old.amenities_no, '{}') then
    if cardinality(new.amenities) > 40 or cardinality(new.amenities_no) > 40 then
      raise exception 'เลือกสิ่งอำนวยความสะดวกได้สูงสุด 40 อย่าง'; end if;
    if exists (select 1 from unnest(new.amenities || new.amenities_no) a where a is null or a = '') then
      raise exception 'รายการสิ่งอำนวยความสะดวกไม่ถูกต้อง'; end if;
    select a into bad from unnest(new.amenities || new.amenities_no) a
      where not exists (select 1 from public.amenities am where am.key = a) limit 1;
    if bad is not null then raise exception 'ไม่พบสิ่งอำนวยความสะดวก "%" ในระบบ', bad; end if;
    -- กันค่าซ้ำ และรายการเดียวกันจะเป็นทั้ง "มี" และ "ไม่มี" ไม่ได้ (ถือว่า "มี")
    new.amenities := coalesce((select array_agg(distinct a order by a) from unnest(new.amenities) a), '{}');
    new.amenities_no := coalesce((select array_agg(distinct a order by a) from unnest(new.amenities_no) a
                                   where a <> all(new.amenities)), '{}');
  end if;
  return new;
end $$;
revoke execute on function public.guard_post_amenities() from public, anon, authenticated;

drop trigger if exists posts_amenities_guard on public.posts;
create trigger posts_amenities_guard before insert or update of amenities, amenities_no on public.posts
  for each row execute function public.guard_post_amenities();

-- ลบรายการได้เฉพาะเมื่อไม่มีประกาศไหนอ้างถึง (ทั้งแบบมีและไม่มี)
create or replace function public.admin_delete_amenity(p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare used int;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select count(*) into used from public.posts where p_key = any(amenities) or p_key = any(amenities_no);
  if used > 0 then raise exception 'มี % ประกาศใช้รายการนี้อยู่ ปิดใช้แทนการลบ (ประกาศเก่าจะได้ยังแสดงป้ายนี้)', used; end if;
  delete from public.amenities where key = lower(p_key);
  perform public.log_admin('amenity_delete', p_key, '{}'::jsonb);
end $$;
revoke execute on function public.admin_delete_amenity(text) from public, anon;
grant execute on function public.admin_delete_amenity(text) to authenticated;
