-- ยืนยันตัวตน (เจ้าของหอ/ขายต่อ/พาร์ทเนอร์): รูปบัตร รูปคู่บัตร และเอกสารต้องอัปโหลดจริงแล้ว
-- เดิมตรวจแค่รูปแบบชื่อไฟล์ คนที่ยิงคำสั่งตรงส่งชื่อไฟล์ที่ไม่มีอยู่จริงได้ แอดมินเปิดดูไม่ได้
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.submit_verification(text,text,text,text,text,text,text,text)'::regprocedure);
  if position('ยังไม่ได้อัปโหลด' in d) = 0 then
    n := replace(d, '  insert into public.verifications (', $q$  if p_selfie_path = p_card_path then raise exception 'รูปหน้าบัตรกับรูปคู่บัตรต้องเป็นคนละรูป'; end if;
  if exists (select 1 from unnest(array[p_selfie_path, p_card_path, p_doc_path]) x where x is not null
      and not exists (select 1 from storage.objects o where o.bucket_id = 'id-verification' and o.name = x)) then
    raise exception 'รูปยังไม่ได้อัปโหลด ลองเลือกรูปแล้วส่งใหม่'; end if;
  insert into public.verifications ($q$);
    if n = d then raise exception 'submit_verification: ไม่พบบรรทัดที่ต้องแก้'; end if;
    execute n;
  end if;
end $do$;
