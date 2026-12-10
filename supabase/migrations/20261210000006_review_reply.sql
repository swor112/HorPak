-- =====================================================================
-- เจ้าของโพสต์ตอบกลับรีวิว
--   * 1 รีวิว ตอบได้ 1 ข้อความ (แก้/ลบได้) · เฉพาะเจ้าของโพสต์ที่ถูกรีวิว (บังคับที่ฐานข้อมูล)
--   * ข้อความตอบห้ามมีเบอร์/LINE (ตัวตรวจเดียวกับรีวิว) · บัญชีที่ถูกระงับตอบไม่ได้ (trigger reviews_banned เดิม)
--   * มีรีวิวใหม่ → แจ้งเจ้าของโพสต์ · เจ้าของตอบครั้งแรก → แจ้งคนเขียนรีวิว
--   * แอดมินลบคำตอบที่ไม่เหมาะสมได้ (บันทึกใน admin_log)
-- =====================================================================
alter table public.reviews add column if not exists owner_reply text;
alter table public.reviews add column if not exists owner_reply_at timestamptz;
alter table public.reviews drop constraint if exists reviews_owner_reply_len;
alter table public.reviews add constraint reviews_owner_reply_len check (owner_reply is null or length(owner_reply) between 1 and 1000);

-- ตัวตรวจข้อมูลติดต่อ: เพิ่มชื่อช่อง "คำตอบรีวิว" ในข้อความเตือน
create or replace function public.guard_contact()
returns trigger language plpgsql set search_path = '' as $$
declare r text; f text; v text;
  labels jsonb := '{"dorm_name":"ชื่อหอ","distance_text":"ระยะทาง","perk":"ของแถม","description":"รายละเอียดหอ","room_no":"เลขห้อง","nickname":"ชื่อเล่น","move_month":"เดือนที่ย้ายเข้า","budget":"งบประมาณ","body":"รีวิว","zone":"โซน","owner_reply":"คำตอบรีวิว"}';
begin
  foreach f in array tg_argv loop
    v := to_jsonb(new) ->> f;
    r := public.contact_violation(v);
    if r is not null then
      raise exception 'ช่อง "%": % · ติดต่อกันได้ผ่านเว็บหลังชำระค่าบริการเท่านั้น', coalesce(labels ->> f, f), r
        using errcode = 'P0001', hint = 'contact_info';
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.guard_contact() from public, anon, authenticated;

drop trigger if exists reviews_no_contact on public.reviews;
create trigger reviews_no_contact before insert or update on public.reviews
  for each row execute function public.guard_contact('body', 'owner_reply');

-- เจ้าของโพสต์ตอบ / แก้ / ลบคำตอบ (ส่งข้อความว่าง = ลบ)
create or replace function public.reply_review(p_review_id bigint, p_body text)
returns public.reviews language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rv public.reviews; owner uuid; dorm text; txt text := nullif(trim(coalesce(p_body, '')), '');
begin
  if uid is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
  if public.is_banned() then raise exception 'บัญชีของคุณถูกระงับ ทำรายการนี้ไม่ได้'; end if;
  select * into rv from public.reviews where id = p_review_id for update;
  if not found then raise exception 'ไม่พบรีวิว'; end if;
  select owner_id, dorm_name into owner, dorm from public.posts where id = rv.post_id;
  if owner is distinct from uid then raise exception 'ตอบรีวิวได้เฉพาะเจ้าของประกาศ'; end if;
  if rv.hidden then raise exception 'รีวิวนี้ถูกทีมงานซ่อนแล้ว ตอบไม่ได้'; end if;
  if length(txt) > 1000 then raise exception 'คำตอบยาวได้ไม่เกิน 1,000 ตัวอักษร'; end if;
  if rv.owner_reply_at > now() - interval '1 minute' then raise exception 'เพิ่งแก้ไปเมื่อกี้ ลองใหม่อีกสักครู่'; end if;

  update public.reviews set owner_reply = txt, owner_reply_at = case when txt is null then null else now() end
  where id = rv.id returning * into rv;
  -- แจ้งคนเขียนรีวิวเฉพาะการตอบครั้งแรก (แก้คำตอบไม่แจ้งซ้ำ)
  if txt is not null and rv.owner_reply_at is not null and not exists (
       select 1 from public.notifications n where n.user_id = rv.author_id and n.link = '/p/' || rv.post_id || '#rv' || rv.id) then
    perform public.notify(rv.author_id, 'system', 'เจ้าของประกาศตอบรีวิวของคุณ', coalesce(dorm, ''), '/p/' || rv.post_id || '#rv' || rv.id);
  end if;
  return rv;
end $$;
revoke execute on function public.reply_review(bigint, text) from public, anon;
grant execute on function public.reply_review(bigint, text) to authenticated;

-- แอดมินลบคำตอบที่ไม่เหมาะสม
create or replace function public.admin_clear_review_reply(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare old text;
begin
  if not public.is_admin() then raise exception 'เฉพาะแอดมิน (ต้องยืนยัน 2 ชั้น)'; end if;
  select owner_reply into old from public.reviews where id = p_id for update;
  if not found then raise exception 'ไม่พบรีวิว'; end if;
  update public.reviews set owner_reply = null, owner_reply_at = null where id = p_id;
  perform public.log_admin('review_reply_clear', p_id::text, jsonb_build_object('reply', old));
end $$;
revoke execute on function public.admin_clear_review_reply(bigint) from public, anon;
grant execute on function public.admin_clear_review_reply(bigint) to authenticated;

-- มีรีวิวใหม่ → แจ้งเจ้าของโพสต์ให้เข้าไปตอบ
create or replace function public.notify_new_review()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner uuid; dorm text;
begin
  select owner_id, dorm_name into owner, dorm from public.posts where id = new.post_id;
  perform public.notify(owner, 'system', 'มีรีวิวใหม่ ' || new.stars || ' ดาว · ตอบกลับได้', dorm, '/p/' || new.post_id || '#rv' || new.id);
  return new;
end $$;
revoke execute on function public.notify_new_review() from public, anon, authenticated;
drop trigger if exists reviews_notify_owner on public.reviews;
create trigger reviews_notify_owner after insert on public.reviews for each row execute function public.notify_new_review();
