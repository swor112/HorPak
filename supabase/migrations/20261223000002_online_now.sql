-- ตัวเลข "กำลังใช้เว็บกี่คน" ที่ทุกคนเห็นบนหัวเว็บ
-- เก็บแค่รหัสสุ่มของเบราว์เซอร์ + เวลาล่าสุด ไม่ผูกกับบัญชี ไม่เก็บ IP (เก็บแค่เลขกลุ่ม 0-4095 จาก IP ย้อนกลับไม่ได้ ใช้กันปั่นตัวเลข)
create unlogged table if not exists public.online_visitors (
  id uuid primary key,
  seen_at timestamptz not null default now(),
  bucket smallint
);
alter table public.online_visitors enable row level security;   -- ไม่มี policy: เข้าได้ผ่าน online_ping() เท่านั้น
revoke all on public.online_visitors from public, anon, authenticated;

create or replace function public.online_ping(p_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  win constant interval := '150 seconds';   -- หน้าเว็บส่งทุก 60 วินาที พลาดได้ 1 ครั้งก่อนหลุดจากยอด
  ip inet; b smallint; n int;
begin
  if p_id is not null then
    update public.online_visitors set seen_at = now() where id = p_id and seen_at < now() - interval '10 seconds';
    if not found and not exists (select 1 from public.online_visitors where id = p_id) then
      begin
        ip := (nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip')::inet;
        if family(ip) = 6 then ip := network(set_masklen(ip, 64)); end if;
        b := (hashtext(host(ip)) & 4095)::smallint;
      exception when others then b := null;
      end;
      -- เพดาน: 100 เครื่องต่อกลุ่ม IP (หอที่ใช้เน็ตร่วมกันยังพอ) และ 5000 ทั้งเว็บ · เกินแล้วยังเห็นยอดได้ แค่ไม่ถูกนับเพิ่ม
      if (select count(*) from public.online_visitors v where v.bucket is not distinct from b and b is not null and v.seen_at > now() - win) < 100
         and (select count(*) from public.online_visitors) < 5000 then
        insert into public.online_visitors (id, bucket) values (p_id, b) on conflict (id) do nothing;
      end if;
    end if;
  end if;
  select count(*) into n from public.online_visitors where seen_at > now() - win;
  return n;
end $$;
revoke execute on function public.online_ping(uuid) from public;
grant execute on function public.online_ping(uuid) to anon, authenticated;

select cron.schedule('horpak-online-cleanup', '*/5 * * * *',
  $$delete from public.online_visitors where seen_at < now() - interval '5 minutes'$$);
