-- กดพร้อมกัน/กดรัว: เพดานที่ใช้การ "นับก่อนแล้วค่อยเพิ่ม" หลุดได้ เพราะทุกคำสั่งนับได้เลขเดิม
-- (ทดสอบโหลด 1,000 คน: ส่งสลิปซ้ำได้ 6 ใบต่อการจอง, จองค้างได้ 11 ห้องทั้งที่เพดาน 2)
-- แก้: คำสั่งของผู้ใช้คนเดียวกันเข้าคิวทีละอัน (คนละคนไม่รอกัน) ล็อกหลุดเองเมื่อจบคำสั่ง
do $do$
declare f text; d text; n text;
  mine constant text := $q$perform pg_advisory_xact_lock(hashtextextended('horpak:user:' || coalesce(auth.uid()::text, ''), 0));$q$;
begin
  foreach f in array array[
    'create_request(bigint,text,text,text,text,text)',
    'submit_payment(text,bigint,text,text)',
    'submit_verification(text,text,text,text,text,text,text,text)',
    'apply_service_partner(text,text,text,text,text[],text,text,boolean,text,text[])',
    'open_dispute(bigint,text,text,text)',
    'report_post(bigint,text,text)',
    'guard_support_rate()', 'guard_favorites_limit()', 'guard_photo_insert()'] loop
    d := pg_get_functiondef(('public.' || f)::regprocedure);
    if position('horpak:user:' in d) = 0 then
      n := regexp_replace(d, '\nbegin\n', E'\nbegin\n  ' || mine || E'\n'); -- begin ตัวแรก = ต้นฟังก์ชัน
      if n = d then raise exception '%: ไม่พบ begin', f; end if;
      execute n;
    end if;
  end loop;
end $do$;

-- กันซ้ำอีกชั้นที่ตาราง
create unique index if not exists payments_one_pending on public.payments (request_id) where status = 'pending' and request_id is not null;
create unique index if not exists verifications_one_pending on public.verifications (user_id) where status = 'pending';
