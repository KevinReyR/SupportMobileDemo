-- Run in a disposable or empty PostgreSQL database. All fixtures roll back.
begin;

create schema auth;
create function public.is_active_user() returns boolean language sql stable as $$
  select current_setting('test.active', true) = 'true'
$$;
create function public.has_role(role_code text) returns boolean language sql stable as $$
  select current_setting('test.role', true) = role_code
$$;

create table public.operation (id bigint primary key, operation_date date not null);
create table public.operation_assignment (
  id bigint primary key,
  operation_id bigint not null references public.operation(id),
  contractor_id bigint,
  deleted_at timestamptz,
  worked_quantity numeric
);

insert into public.operation values
  (1, (now() at time zone 'America/Bogota')::date),
  (2, (now() at time zone 'America/Bogota')::date),
  (3, (now() at time zone 'America/Bogota')::date - 1),
  (4, (now() at time zone 'America/Bogota')::date + 1);
insert into public.operation_assignment values
  (1, 1, 10, null, 1),
  (2, 2, 10, null, 1),
  (3, 1, 20, null, 1),
  (4, 1, 30, now(), 1),
  (5, 3, 40, null, 1),
  (6, 4, 50, null, 1),
  (7, 2, 60, null, 0);

\ir ../../supabase/migrations/202611300002_today_contractor_assignments.sql

do $$
begin
  if has_function_privilege('anon', 'public.get_today_contractor_assignments()', 'execute') then
    raise exception 'Anonymous users may execute the assignment RPC';
  end if;
  if not has_function_privilege('authenticated', 'public.get_today_contractor_assignments()', 'execute') then
    raise exception 'Authenticated users cannot execute the assignment RPC';
  end if;
end;
$$;

set role authenticated;
select set_config('test.active', 'true', true);
select set_config('test.role', 'COORDINATOR', true);
do $$
declare
  snapshot record;
begin
  select * into snapshot from public.get_today_contractor_assignments();
  if snapshot.assignment_date is distinct from (now() at time zone 'America/Bogota')::date
    or snapshot.contractor_ids is distinct from array[10, 20, 60]::bigint[] then
    raise exception 'Unexpected assignment snapshot: %', row_to_json(snapshot);
  end if;
end;
$$;

select set_config('test.role', 'DIRECTOR', true);
do $$
begin
  if (select contractor_ids from public.get_today_contractor_assignments())
    is distinct from array[10, 20, 60]::bigint[] then
    raise exception 'Director assignment snapshot differs';
  end if;
end;
$$;

reset role;
delete from public.operation_assignment;
set role authenticated;
do $$
begin
  if (select contractor_ids from public.get_today_contractor_assignments())
    is distinct from array[]::bigint[] then
    raise exception 'Empty day did not return an empty assignment list';
  end if;
end;
$$;

select set_config('test.role', 'CLIENT', true);
do $$
begin
  begin
    perform public.get_today_contractor_assignments();
    raise exception 'Client was allowed to see assignments';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('test.role', 'COORDINATOR', true);
select set_config('test.active', 'false', true);
do $$
begin
  begin
    perform public.get_today_contractor_assignments();
    raise exception 'Inactive user was allowed to see assignments';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
rollback;
