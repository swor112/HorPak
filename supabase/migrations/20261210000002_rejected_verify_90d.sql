-- =====================================================================
-- นโยบายความเป็นส่วนตัวฉบับที่ 2: หลักฐานยืนยันตัวตนที่ "ไม่ผ่าน" ลบอัตโนมัติ 90 วันหลังแจ้งผล
-- ที่ "ผ่าน" เก็บตลอดที่บัญชียังใช้งาน (ลบพร้อมบัญชี) · สลิปเหมือนเดิม 180 วัน
-- =====================================================================
create or replace function public.pdpa_due_files()
returns table (bucket text, path text, ref_kind text, ref_id bigint)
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
      and not exists (select 1 from public.disputes d where d.payment_id = p.id and d.status in ('open', 'investigating'));
$$;

create or replace function public.pdpa_mark_purged(p_items jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare it jsonb; nc int := 0; ns int := 0; nd int := 0; np int := 0;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if it ->> 'ref_kind' = 'card' then update public.verifications set card_path = null where id = (it ->> 'ref_id')::bigint; nc := nc + 1;
    elsif it ->> 'ref_kind' = 'selfie' then update public.verifications set selfie_path = null where id = (it ->> 'ref_id')::bigint; ns := ns + 1;
    elsif it ->> 'ref_kind' = 'doc' then update public.verifications set doc_path = null where id = (it ->> 'ref_id')::bigint; nd := nd + 1;
    elsif it ->> 'ref_kind' = 'slip' then update public.payments set slip_purged_at = now() where id = (it ->> 'ref_id')::bigint; np := np + 1;
    end if;
  end loop;
  insert into public.admin_log (actor_id, action, target, detail)
  values (null, 'pdpa_purge', 'storage', jsonb_build_object('cards', nc, 'selfies', ns, 'docs', nd, 'slips', np));
end $$;

revoke execute on function public.pdpa_due_files() from public, anon, authenticated;
revoke execute on function public.pdpa_mark_purged(jsonb) from public, anon, authenticated;
grant execute on function public.pdpa_due_files() to service_role;
grant execute on function public.pdpa_mark_purged(jsonb) to service_role;
