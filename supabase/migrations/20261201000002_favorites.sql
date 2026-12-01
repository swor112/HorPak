-- =====================================================================
-- ถูกใจประกาศ: ผู้ใช้กดหัวใจเก็บหอที่สนใจไว้ กลับมาดูได้ที่หน้า "ที่ถูกใจ" (/saved)
-- เห็นและแก้ได้เฉพาะของตัวเอง · ลบบัญชีหรือลบประกาศแล้วรายการถูกใจหายตาม
-- =====================================================================
create table public.favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_id bigint not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index on public.favorites (post_id);
alter table public.favorites enable row level security;

create policy "favorites: own read" on public.favorites for select to authenticated
  using (user_id = (select auth.uid()));
create policy "favorites: own insert" on public.favorites for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "favorites: own delete" on public.favorites for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.favorites from anon, public;
grant select, insert, delete on public.favorites to authenticated;

-- กดถูกใจได้สูงสุด 300 ประกาศต่อบัญชี (กันสแปม)
create or replace function public.guard_favorites_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.favorites where user_id = new.user_id) >= 300 then
    raise exception 'ถูกใจได้สูงสุด 300 ประกาศ ลองเอาประกาศเก่าออกก่อน';
  end if;
  return new;
end $$;
revoke execute on function public.guard_favorites_limit() from public, anon, authenticated;
create trigger favorites_limit before insert on public.favorites for each row execute function public.guard_favorites_limit();
