create or replace function public.admin_delete_case(p_case_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.app_caretaker_role();
begin
  if coalesce(v_role not in ('admin', 'caretaker'), true) then
    raise exception 'Active caretaker role required';
  end if;

  if not exists (
    select 1
    from public.itpc_takecare_cases
    where id = p_case_id
      and (v_role = 'admin' or created_by = auth.uid())
  ) then
    raise exception 'Case not found or not authorized';
  end if;

  delete from public.itpc_takecare_case_service_forms where case_id = p_case_id;
  delete from public.itpc_takecare_case_signatures where case_id = p_case_id;
  delete from public.itpc_takecare_case_updates where case_id = p_case_id;
  delete from public.itpc_takecare_case_students where case_id = p_case_id;
  delete from public.itpc_takecare_case_caretakers where case_id = p_case_id;
  delete from public.itpc_takecare_cases where id = p_case_id;
end;
$$;

revoke all on function public.admin_delete_case(uuid) from public, anon;
grant execute on function public.admin_delete_case(uuid) to authenticated;

notify pgrst, 'reload schema';
