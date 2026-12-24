-- รูปบัตรประชาชน / รูปคู่บัตร / สลิป ที่อัปโหลดแล้วแต่ส่งไม่สำเร็จ (เน็ตหลุดกลางทาง) ไม่ผูกกับรายการไหนเลย
-- ผู้ใช้ลบไฟล์ใน 2 ถังนี้เองไม่ได้ และงานลบประจำวันมองไม่เห็น จึงค้างอยู่ตลอด → ลบเมื่อครบ 7 วัน

create or replace function public.pdpa_due_files()
returns table(bucket text, path text, ref_kind text, ref_id bigint)
language sql stable security definer set search_path = '' as $$
  select 'id-verification', v.card_path, 'card', v.id from public.verifications v
    where v.card_path is not null and v.status = 'rejected' and v.reviewed_at < now() - interval '90 days'
  union all
  select 'id-verification', v.selfie_path, 'selfie', v.id from public.verifications v
    where v.selfie_path is not null and v.status = 'rejected' and v.reviewed_at < now() - interval '90 days'
  union all
  select 'id-verification', v.doc_path, 'doc', v.id from public.verifications v
    where v.doc_path is not null and v.status = 'rejected' and v.reviewed_at < now() - interval '90 days'
  union all
  select 'slips', p.slip_path, 'slip', p.id from public.payments p
    where p.slip_purged_at is null and p.status <> 'pending' and p.reviewed_at < now() - interval '180 days'
      and not exists (select 1 from public.disputes d where d.payment_id = p.id and d.status in ('open', 'investigating'))
  union all
  select o.bucket_id, o.name, 'orphan', null::bigint from storage.objects o
    where o.bucket_id in ('id-verification', 'slips') and o.created_at < now() - interval '7 days'
      and o.name not in (
        select p.slip_path from public.payments p
        union all select v.card_path from public.verifications v where v.card_path is not null
        union all select v.selfie_path from public.verifications v where v.selfie_path is not null
        union all select v.doc_path from public.verifications v where v.doc_path is not null);
$$;

-- เนื้อเดิมจาก 20261219000004 + นับไฟล์ค้างในประวัติแอดมิน
create or replace function public.pdpa_mark_purged(p_items jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare it jsonb; nc int := 0; ns int := 0; nd int := 0; np int := 0; no int := 0; nm int := 0;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if it ->> 'ref_kind' = 'card' then update public.verifications set card_path = null where id = (it ->> 'ref_id')::bigint; nc := nc + 1;
    elsif it ->> 'ref_kind' = 'selfie' then update public.verifications set selfie_path = null where id = (it ->> 'ref_id')::bigint; ns := ns + 1;
    elsif it ->> 'ref_kind' = 'doc' then update public.verifications set doc_path = null where id = (it ->> 'ref_id')::bigint; nd := nd + 1;
    elsif it ->> 'ref_kind' = 'slip' then update public.payments set slip_purged_at = now(), slip_check = null where id = (it ->> 'ref_id')::bigint; np := np + 1;
    elsif it ->> 'ref_kind' = 'orphan' then no := no + 1;
    end if;
  end loop;
  update public.slip_checks set message = null where message is not null and created_at < now() - interval '90 days';
  get diagnostics nm = row_count;
  insert into public.admin_log (actor_id, action, target, detail)
  values (null, 'pdpa_purge', 'storage', jsonb_build_object('cards', nc, 'selfies', ns, 'docs', nd, 'slips', np, 'orphans', no, 'slip_check_messages', nm));
end $$;
revoke execute on function public.pdpa_due_files(), public.pdpa_mark_purged(jsonb) from public, anon, authenticated;
grant execute on function public.pdpa_due_files(), public.pdpa_mark_purged(jsonb) to service_role;
