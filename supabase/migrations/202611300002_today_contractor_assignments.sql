create or replace function public.get_today_contractor_assignments()
returns table (assignment_date date, contractor_ids bigint[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Bogota')::date;
begin
  if not public.is_active_user()
    or not (public.has_role('DIRECTOR') or public.has_role('COORDINATOR')) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  return query
    select v_today,
      coalesce(array_agg(distinct assignment.contractor_id order by assignment.contractor_id), array[]::bigint[])
    from public.operation operation
    join public.operation_assignment assignment on assignment.operation_id = operation.id
    where operation.operation_date = v_today
      and assignment.deleted_at is null
      and assignment.contractor_id is not null;
end;
$$;

revoke all on function public.get_today_contractor_assignments() from public, anon;
grant execute on function public.get_today_contractor_assignments() to authenticated;

notify pgrst, 'reload schema';
