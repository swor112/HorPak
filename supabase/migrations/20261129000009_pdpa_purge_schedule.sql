-- ตั้งเวลาลบไฟล์ส่วนบุคคลที่ครบกำหนด ทุกวัน 03:00 เวลาไทย (20:00 UTC) ผ่าน Edge Function "pdpa"
create extension if not exists pg_net with schema extensions;
-- รหัสสุ่มสำหรับเรียก Edge Function (สร้างในฐานข้อมูล ไม่อยู่ในโค้ด)
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'pdpa_cron_key', 'ใช้เรียก Edge Function pdpa จากตัวตั้งเวลา')
where not exists (select 1 from vault.secrets where name = 'pdpa_cron_key');

select cron.schedule('horpak-pdpa-purge', '0 20 * * *', $cron$
  select net.http_post(
    url := 'https://nlzxexjbkdphovlnnwso.supabase.co/functions/v1/pdpa',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'pdpa_cron_key')),
    body := '{"action":"purge"}'::jsonb,
    timeout_milliseconds := 60000);
$cron$);
