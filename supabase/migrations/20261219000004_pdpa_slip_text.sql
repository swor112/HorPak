-- =====================================================================
-- PDPA: ข้อความผลตรวจสลิปมีชื่อ/เลขบัญชีผู้โอน-ผู้รับ ไม่ถูกล้างเลย
--   * slip_checks.message (บันทึกทุกครั้งที่ระบบตรวจสลิป) → ล้างเป็น null เมื่อเก่ากว่า 90 วัน
--   * payments.slip_check (ผลจาก SlipOK เต็มก้อน) → ล้างพร้อมรูปสลิป (ครบ 180 วัน ตาม pdpa_due_files)
--     ยอด/เลขอ้างอิงยังอยู่ในคอลัมน์ amount / slip_trans_ref (ใช้กันสลิปซ้ำได้ตามเดิม)
-- ทำใน pdpa_mark_purged() ที่ edge function pdpa เรียกทุกวันอยู่แล้ว (เนื้อเดิมจาก 20261210000002)
-- =====================================================================
create or replace function public.pdpa_mark_purged(p_items jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare it jsonb; nc int := 0; ns int := 0; nd int := 0; np int := 0; nm int := 0;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if it ->> 'ref_kind' = 'card' then update public.verifications set card_path = null where id = (it ->> 'ref_id')::bigint; nc := nc + 1;
    elsif it ->> 'ref_kind' = 'selfie' then update public.verifications set selfie_path = null where id = (it ->> 'ref_id')::bigint; ns := ns + 1;
    elsif it ->> 'ref_kind' = 'doc' then update public.verifications set doc_path = null where id = (it ->> 'ref_id')::bigint; nd := nd + 1;
    elsif it ->> 'ref_kind' = 'slip' then update public.payments set slip_purged_at = now(), slip_check = null where id = (it ->> 'ref_id')::bigint; np := np + 1;
    end if;
  end loop;
  update public.slip_checks set message = null where message is not null and created_at < now() - interval '90 days';
  get diagnostics nm = row_count;
  insert into public.admin_log (actor_id, action, target, detail)
  values (null, 'pdpa_purge', 'storage', jsonb_build_object('cards', nc, 'selfies', ns, 'docs', nd, 'slips', np, 'slip_check_messages', nm));
end $$;
revoke execute on function public.pdpa_mark_purged(jsonb) from public, anon, authenticated;
grant execute on function public.pdpa_mark_purged(jsonb) to service_role;
