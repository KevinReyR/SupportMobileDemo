-- A closed operation may be corrected only by a Director. Its materialized
-- financial rows are rebuilt in the same transaction as the edit and audit.
alter table public.operation_change_history drop constraint if exists operation_change_history_change_type_check;
alter table public.operation_change_history add constraint operation_change_history_change_type_check
  check (change_type in (
    'DATE_CHANGED', 'CLIENT_CHANGED', 'AREA_CHANGED', 'OPERATION_TYPE_CHANGED',
    'SHIFT_CHANGED', 'SERVICE_UNIT_TYPE_CHANGED', 'PLANNED_UNITS_CHANGED',
    'CONTRACTOR_ADDED', 'CONTRACTOR_REMOVED', 'CLOSED_FIELD_CHANGED',
    'CLOSED_ASSIGNMENT_CHANGED', 'CLOSED_TOTALS_RECALCULATED'
  ));

-- The existing assignment trigger checks today's contract status. Historical
-- corrections must check the contract on the operation date instead.
create or replace function public.enforce_operation_assignment_availability()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  target_date date;
  target_type_code text;
  contractor_name text;
  other_turnos integer;
begin
  select o.operation_date, ot.code into target_date, target_type_code
  from public.operation o join public.operation_type ot on ot.id = o.operation_type_id
  where o.id = new.operation_id;
  if target_date is null then raise exception 'La operacion seleccionada no existe'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'operation-assignment:' || target_date::text || ':' || new.contractor_id::text, 0));
  if new.deleted_at is not null then return new; end if;
  contractor_name := coalesce(public.contractor_display_name(new.contractor_id), 'El contratista seleccionado');
  if current_setting('app.closed_operation_edit', true) = 'true' and public.has_role('DIRECTOR') then
    if not exists (
      select 1 from public.contractor_contract cc
      where cc.contractor_id = new.contractor_id and cc.start_date <= target_date
        and (cc.end_date is null or cc.end_date >= target_date)
    ) then raise exception '% no tiene contrato vigente para la fecha de la operacion', contractor_name; end if;
  elsif not public.contractor_has_active_contract(new.contractor_id) then
    raise exception '% no tiene contrato activo y no puede asignarse a la operacion', contractor_name;
  end if;
  if target_type_code = 'TURNO' then
    if exists (
      select 1 from public.operation_assignment oa
      join public.operation o on o.id = oa.operation_id
      join public.operation_type ot on ot.id = o.operation_type_id
      where oa.contractor_id = new.contractor_id and oa.deleted_at is null
        and oa.id <> coalesce(new.id, -1) and o.id <> new.operation_id
        and o.operation_date = target_date and ot.code = 'DESCARGUE'
    ) then raise exception '% ya esta asignado a un descargue en esta fecha', contractor_name; end if;
    select count(*)::integer into other_turnos
    from public.operation_assignment oa
    join public.operation o on o.id = oa.operation_id
    join public.operation_type ot on ot.id = o.operation_type_id
    where oa.contractor_id = new.contractor_id and oa.deleted_at is null
      and oa.id <> coalesce(new.id, -1) and o.id <> new.operation_id
      and o.operation_date = target_date and ot.code = 'TURNO';
    if other_turnos >= 2 then raise exception '% ya tiene dos turnos en esta fecha', contractor_name; end if;
  elsif target_type_code = 'DESCARGUE' and exists (
    select 1 from public.operation_assignment oa
    join public.operation o on o.id = oa.operation_id
    join public.operation_type ot on ot.id = o.operation_type_id
    where oa.contractor_id = new.contractor_id and oa.deleted_at is null
      and oa.id <> coalesce(new.id, -1) and o.id <> new.operation_id
      and o.operation_date = target_date and ot.code = 'TURNO'
  ) then raise exception '% ya esta asignado a una operacion de turno en esta fecha', contractor_name; end if;
  return new;
end;
$$;

create or replace function public.update_closed_operation(
  p_operation_id bigint, p_operation_date date, p_client_id bigint, p_area_id bigint,
  p_shift_id bigint, p_service_unit_type_id bigint, p_planned_units numeric,
  p_actual_units numeric, p_observations text, p_assignments jsonb,
  p_confirmed_second_shift_contractor_ids bigint[] default '{}'::bigint[]
) returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  target public.operation%rowtype;
  kind text;
  sale_rate numeric;
  cost_rate numeric;
  extra_sale_rate numeric;
  extra_cost_rate numeric;
  before_header jsonb;
  after_header jsonb;
  before_assignments jsonb;
  after_assignments jsonb;
  old_totals jsonb;
  new_totals jsonb;
  change_group uuid := gen_random_uuid();
  actor_name text;
  field record;
  person record;
  previous_person jsonb;
  next_person jsonb;
  change_count integer := 0;
begin
  if not public.has_role('DIRECTOR') then raise exception 'Solo el Director puede editar operaciones cerradas'; end if;
  select * into target from public.operation where id = p_operation_id for update;
  if target.id is null or target.status <> 'CERRADO' then raise exception 'La operacion no esta cerrada'; end if;
  if not public.has_client_access(target.client_id) or not public.has_client_access(p_client_id) then
    raise exception 'No tienes acceso al cliente';
  end if;
  select code into kind from public.operation_type where id = target.operation_type_id;
  if kind not in ('TURNO', 'DESCARGUE') then raise exception 'Tipo de operacion no valido'; end if;
  if p_operation_date is null or p_client_id is null or p_area_id is null then
    raise exception 'Completa la fecha, el cliente y el area';
  end if;
  if not exists (select 1 from public.area where id = p_area_id and client_id = p_client_id) then
    raise exception 'El area no pertenece al cliente';
  end if;
  if exists (select 1 from public.statement_operations where operation_id = p_operation_id and active) then
    raise exception 'Anula el acta de servicio antes de editar esta operacion';
  end if;
  if jsonb_typeof(p_assignments) is distinct from 'array' or jsonb_array_length(p_assignments) = 0 then
    raise exception 'Asigna al menos un contratista';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_assignments) as a(contractor_id bigint)
    where a.contractor_id is null
  ) or exists (
    select 1 from jsonb_to_recordset(p_assignments) as a(contractor_id bigint)
    group by contractor_id having count(*) > 1
  ) then raise exception 'Los contratistas deben ser validos y no estar repetidos'; end if;
  if exists (
    select 1 from jsonb_to_recordset(p_assignments) as a(
      contractor_id bigint, attendance_status text, extra_hours numeric, discharged_units numeric)
    where a.attendance_status not in ('ASISTIÓ', 'AUSENTE', 'INCAPACIDAD')
       or a.attendance_status is null or a.extra_hours is null or a.extra_hours < 0
       or a.discharged_units is null or a.discharged_units < 0
       or a.discharged_units <> round(a.discharged_units, 2)
       or (a.attendance_status <> 'ASISTIÓ' and (a.extra_hours <> 0 or a.discharged_units <> 0))
  ) then raise exception 'Asistencia, horas extra o unidades invalidas'; end if;
  if exists (
    select 1 from jsonb_to_recordset(p_assignments) as a(contractor_id bigint)
    where not exists (
      select 1 from public.contractor_contract cc
      where cc.contractor_id = a.contractor_id and cc.start_date <= p_operation_date
        and (cc.end_date is null or cc.end_date >= p_operation_date)
    )
  ) then raise exception 'Un contratista no tiene contrato vigente para la nueva fecha'; end if;
  -- Serialize against an administrator closing a monthly payroll period.
  perform 1 from public.contractor_payroll_periods pp
  where pp.contractor_id in (
    select contractor_id from public.operation_assignment
    where operation_id = p_operation_id and deleted_at is null
    union select contractor_id from jsonb_to_recordset(p_assignments) a(contractor_id bigint)
  ) and (target.operation_date between pp.period_start and pp.period_end
    or p_operation_date between pp.period_start and pp.period_end)
  order by pp.id for update;
  if exists (
    select 1 from public.contractor_payroll_periods pp
    where pp.status = 'CLOSED'
      and pp.contractor_id in (
        select contractor_id from public.operation_assignment
        where operation_id = p_operation_id and deleted_at is null
        union select contractor_id from jsonb_to_recordset(p_assignments) a(contractor_id bigint)
      )
      and (target.operation_date between pp.period_start and pp.period_end
        or p_operation_date between pp.period_start and pp.period_end)
  ) or exists (
    select 1 from public.payroll_replaced_shift_costs prs
    join public.shift_costs sc on sc.id = prs.shift_cost_id
    where sc.operation_id = p_operation_id
  ) then raise exception 'La operacion afecta una nomina mensual cerrada'; end if;

  if kind = 'TURNO' then
    if p_shift_id is null or not exists (
      select 1 from public.shift where id = p_shift_id and area_id = p_area_id
    ) then raise exception 'Selecciona un turno del area'; end if;
    if p_service_unit_type_id is not null or p_planned_units is not null or p_actual_units is not null then
      raise exception 'Una operacion de turno no puede tener unidades de descargue'; end if;
    select sale_price, cost_price into sale_rate, cost_rate
    from public.current_shift_rate(p_shift_id, p_operation_date);
    select sale_price, cost_price into extra_sale_rate, extra_cost_rate
    from public.current_area_extra_hour_rate(p_area_id, p_operation_date);
    if sale_rate is null or cost_rate is null or extra_sale_rate is null or extra_cost_rate is null then
      raise exception 'Faltan tarifas de turno u horas extra para la fecha'; end if;
    if exists (
      select 1 from jsonb_to_recordset(p_assignments) a(extra_hours numeric)
      where extra_hours <> round(extra_hours, 2)
    ) then raise exception 'Las horas extra admiten maximo dos decimales'; end if;
  else
    if p_shift_id is not null or p_service_unit_type_id is null or not exists (
      select 1 from public.service_unit_type where id = p_service_unit_type_id
    ) then raise exception 'Selecciona un tipo de unidad valido'; end if;
    if p_planned_units is null or p_planned_units <= 0 or p_planned_units <> round(p_planned_units, 2)
       or p_actual_units is null or p_actual_units < 0 or p_actual_units <> round(p_actual_units, 2) then
      raise exception 'Las unidades deben ser validas y tener maximo dos decimales'; end if;
    if (select coalesce(sum(a.discharged_units), 0)
        from jsonb_to_recordset(p_assignments) a(discharged_units numeric)) <> p_actual_units then
      raise exception 'Las unidades por contratista no suman el total'; end if;
    if p_actual_units > 0 and not exists (
      select 1 from jsonb_to_recordset(p_assignments) a(attendance_status text)
      where attendance_status = 'ASISTIÓ'
    ) then raise exception 'Debe existir al menos un contratista asistente'; end if;
    if p_actual_units = 0 and nullif(btrim(p_observations), '') is null then
      raise exception 'Explica por que el descargue tiene cero unidades'; end if;
    if exists (select 1 from jsonb_to_recordset(p_assignments) a(extra_hours numeric) where extra_hours <> 0) then
      raise exception 'El descargue no registra horas extra'; end if;
    select sale_price, cost_price into sale_rate, cost_rate
    from public.current_service_unit_rate(p_area_id, p_service_unit_type_id, p_operation_date);
    if sale_rate is null or cost_rate is null then raise exception 'Falta la tarifa de descargue para la fecha'; end if;
  end if;

  select jsonb_build_object(
    'Fecha', target.operation_date, 'Cliente', target.client_id, 'Área', target.area_id,
    'Turno', target.shift_id, 'Tipo de unidad', target.service_unit_type_id,
    'Unidades planeadas', target.planned_units, 'Unidades descargadas', target.actual_units,
    'Observaciones', target.observations) into before_header;
  select jsonb_build_object(
    'Fecha', p_operation_date, 'Cliente', p_client_id, 'Área', p_area_id,
    'Turno', p_shift_id, 'Tipo de unidad', p_service_unit_type_id,
    'Unidades planeadas', p_planned_units, 'Unidades descargadas', p_actual_units,
    'Observaciones', nullif(btrim(p_observations), '')) into after_header;
  select coalesce(jsonb_agg(jsonb_build_object(
    'contractor_id', contractor_id, 'attendance_status', ats.name,
    'extra_hours', coalesce(extra_hours, 0), 'discharged_units', coalesce(discharged_units, 0),
    'observations', nullif(btrim(oa.observations), '')) order by contractor_id), '[]'::jsonb)
  into before_assignments
  from public.operation_assignment oa
  left join public.attendance_status ats on ats.id = oa.attendance_status_id
  where oa.operation_id = p_operation_id and oa.deleted_at is null;
  select coalesce(jsonb_agg(jsonb_build_object(
    'contractor_id', a.contractor_id, 'attendance_status', a.attendance_status,
    'extra_hours', a.extra_hours, 'discharged_units', a.discharged_units,
    'observations', nullif(btrim(a.observations), '')) order by a.contractor_id), '[]'::jsonb)
  into after_assignments
  from jsonb_to_recordset(p_assignments) a(
    contractor_id bigint, attendance_status text, extra_hours numeric,
    discharged_units numeric, observations text);
  if before_header = after_header and before_assignments = after_assignments then return 0; end if;

  select jsonb_build_object('venta', coalesce(sum(total_sale),0)) into old_totals
  from (select total_sale from public.shift_sales where operation_id=p_operation_id
        union all select total_sale from public.discharge_sales where operation_id=p_operation_id) sales;
  old_totals := old_totals || jsonb_build_object('costo',
    (select coalesce(sum(total_cost),0) from (
      select total_cost from public.shift_costs where operation_id=p_operation_id
      union all select total_cost from public.discharge_costs where operation_id=p_operation_id
    ) costs));

  perform 1 from public.operation_assignment where operation_id=p_operation_id for update;
  for person in
    select distinct contractor_id from (
      select contractor_id from public.operation_assignment where operation_id=p_operation_id and deleted_at is null
      union select contractor_id from jsonb_to_recordset(p_assignments) a(contractor_id bigint)
    ) ids order by contractor_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(
      'operation-assignment:' || target.operation_date::text || ':' || person.contractor_id::text, 0));
    perform pg_advisory_xact_lock(hashtextextended(
      'operation-assignment:' || p_operation_date::text || ':' || person.contractor_id::text, 0));
    if kind = 'TURNO' and (
      target.operation_date is distinct from p_operation_date
      or target.shift_id is distinct from p_shift_id
      or not exists (
        select 1 from public.operation_assignment old_assignment
        where old_assignment.operation_id=p_operation_id and old_assignment.deleted_at is null
          and old_assignment.contractor_id=person.contractor_id
      )
    ) and exists (
      select 1 from public.operation_assignment oa
      join public.operation o on o.id=oa.operation_id
      join public.operation_type ot on ot.id=o.operation_type_id
      where oa.contractor_id=person.contractor_id and oa.deleted_at is null
        and o.id<>p_operation_id and o.operation_date=p_operation_date and ot.code='TURNO'
    ) and person.contractor_id in (
      select contractor_id from jsonb_to_recordset(p_assignments) a(contractor_id bigint)
    ) and not (person.contractor_id = any(coalesce(p_confirmed_second_shift_contractor_ids,'{}'::bigint[])))
    then raise exception 'Confirma el segundo turno del contratista %', public.contractor_display_name(person.contractor_id); end if;
  end loop;

  -- Remove old financial rows before retiring assignments. This also removes
  -- rules that no longer apply when a date, contract or participant changes.
  delete from public.shift_costs where operation_id=p_operation_id;
  delete from public.discharge_costs where operation_id=p_operation_id;
  delete from public.shift_sales where operation_id=p_operation_id;
  delete from public.discharge_sales where operation_id=p_operation_id;
  perform set_config('app.closed_operation_edit', 'true', true);
  update public.operation_assignment oa set deleted_at=public.colombia_now(), updated_at=public.colombia_now()
  where oa.operation_id=p_operation_id and oa.deleted_at is null
    and not exists (
      select 1 from jsonb_to_recordset(p_assignments) a(contractor_id bigint)
      where a.contractor_id=oa.contractor_id
    );
  update public.operation set operation_date=p_operation_date, client_id=p_client_id, area_id=p_area_id,
    shift_id=p_shift_id, service_unit_type_id=p_service_unit_type_id,
    planned_units=p_planned_units, actual_units=p_actual_units,
    unit_sale_price_snapshot=case when kind='DESCARGUE' then sale_rate else null end,
    unit_cost_price_snapshot=case when kind='DESCARGUE' then cost_rate else null end,
    observations=nullif(btrim(p_observations),''), status='PENDIENTE'
  where id=p_operation_id;
  update public.operation_assignment oa set
    attendance_status_id=case a.attendance_status when 'ASISTIÓ' then 1 when 'AUSENTE' then 2 else 3 end,
    worked_quantity=case when a.attendance_status='ASISTIÓ' then 1 else 0 end,
    extra_hours=case when kind='TURNO' then a.extra_hours else 0 end,
    discharged_units=case when kind='DESCARGUE' then a.discharged_units else null end,
    unit_sale_price=sale_rate, unit_cost_price=cost_rate,
    unit_extra_hour_cost_price=case when kind='TURNO' then extra_cost_rate else null end,
    total_sale=case when kind='TURNO' then
      (case when a.attendance_status='ASISTIÓ' then sale_rate else 0 end)+a.extra_hours*extra_sale_rate
      else a.discharged_units*sale_rate end,
    total_cost=case when kind='TURNO' then
      (case when a.attendance_status='ASISTIÓ' then cost_rate else 0 end)+a.extra_hours*extra_cost_rate
      else a.discharged_units*cost_rate end,
    observations=nullif(btrim(a.observations),''), updated_at=public.colombia_now()
  from jsonb_to_recordset(p_assignments) a(
    contractor_id bigint, attendance_status text, extra_hours numeric,
    discharged_units numeric, observations text)
  where oa.operation_id=p_operation_id and oa.deleted_at is null and oa.contractor_id=a.contractor_id;
  insert into public.operation_assignment(
    operation_id, contractor_id, planned_quantity, attendance_status_id, worked_quantity,
    extra_hours, discharged_units, unit_sale_price, unit_cost_price,
    unit_extra_hour_cost_price, total_sale, total_cost, observations, planned_by)
  select p_operation_id, a.contractor_id, 1,
    case a.attendance_status when 'ASISTIÓ' then 1 when 'AUSENTE' then 2 else 3 end,
    case when a.attendance_status='ASISTIÓ' then 1 else 0 end,
    case when kind='TURNO' then a.extra_hours else 0 end,
    case when kind='DESCARGUE' then a.discharged_units else null end,
    sale_rate, cost_rate, case when kind='TURNO' then extra_cost_rate else null end,
    case when kind='TURNO' then
      (case when a.attendance_status='ASISTIÓ' then sale_rate else 0 end)+a.extra_hours*extra_sale_rate
      else a.discharged_units*sale_rate end,
    case when kind='TURNO' then
      (case when a.attendance_status='ASISTIÓ' then cost_rate else 0 end)+a.extra_hours*extra_cost_rate
      else a.discharged_units*cost_rate end,
    nullif(btrim(a.observations),''), auth.uid()
  from jsonb_to_recordset(p_assignments) a(
    contractor_id bigint, attendance_status text, extra_hours numeric,
    discharged_units numeric, observations text)
  where not exists (
    select 1 from public.operation_assignment oa
    where oa.operation_id=p_operation_id and oa.contractor_id=a.contractor_id and oa.deleted_at is null
  );
  if kind='TURNO' then
    perform public.review_operation(p_operation_id,'CERRADO',null);
  else
    perform public.review_discharge_operation(p_operation_id,'CERRADO',null);
  end if;
  update public.operation set closed_by=target.closed_by, closed_at=target.closed_at,
    verify_by=target.verify_by, verify_at=target.verify_at,
    review_observations=target.review_observations
  where id=p_operation_id;
  select jsonb_build_object('venta', coalesce(sum(total_sale),0)) into new_totals
  from (select total_sale from public.shift_sales where operation_id=p_operation_id
        union all select total_sale from public.discharge_sales where operation_id=p_operation_id) sales;
  new_totals := new_totals || jsonb_build_object('costo',
    (select coalesce(sum(total_cost),0) from (
      select total_cost from public.shift_costs where operation_id=p_operation_id
      union all select total_cost from public.discharge_costs where operation_id=p_operation_id
    ) costs));

  select nullif(btrim(concat_ws(' ', name, last_name)), '') into actor_name
  from public.user_profiles where id=auth.uid();
  actor_name := coalesce(actor_name,'Director');
  for field in select key, value from jsonb_each(before_header) loop
    if field.value is distinct from after_header -> field.key then
      insert into public.operation_change_history(
        operation_id,change_group_id,change_type,description,old_value,new_value,changed_by,changed_by_name)
      values(p_operation_id,change_group,'CLOSED_FIELD_CHANGED',
        'Se cambió '||field.key,field.value,after_header->field.key,auth.uid(),actor_name);
      change_count := change_count+1;
    end if;
  end loop;
  for person in
    select distinct contractor_id from (
      select (value->>'contractor_id')::bigint contractor_id from jsonb_array_elements(before_assignments)
      union select (value->>'contractor_id')::bigint from jsonb_array_elements(after_assignments)
    ) ids order by contractor_id
  loop
    select value into previous_person from jsonb_array_elements(before_assignments)
    where (value->>'contractor_id')::bigint=person.contractor_id;
    select value into next_person from jsonb_array_elements(after_assignments)
    where (value->>'contractor_id')::bigint=person.contractor_id;
    if previous_person is distinct from next_person then
      insert into public.operation_change_history(
        operation_id,change_group_id,change_type,description,old_value,new_value,changed_by,changed_by_name)
      values(p_operation_id,change_group,
        case when previous_person is null then 'CONTRACTOR_ADDED'
          when next_person is null then 'CONTRACTOR_REMOVED' else 'CLOSED_ASSIGNMENT_CHANGED' end,
        case when previous_person is null then 'Se añadió ' when next_person is null then 'Se retiró '
          else 'Se modificó asistencia o producción de ' end
          || coalesce(public.contractor_display_name(person.contractor_id),person.contractor_id::text),
        previous_person,next_person,auth.uid(),actor_name);
      change_count := change_count+1;
    end if;
  end loop;
  insert into public.operation_change_history(
    operation_id,change_group_id,change_type,description,old_value,new_value,changed_by,changed_by_name)
  values(p_operation_id,change_group,'CLOSED_TOTALS_RECALCULATED',
    'Se recalcularon venta y costos de la operación',old_totals,new_totals,auth.uid(),actor_name);
  return change_count;
end;
$$;

create or replace function public.get_closed_operation_edit_block(p_operation_id bigint)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare target public.operation%rowtype;
begin
  if not public.has_role('DIRECTOR') then raise exception 'Solo el Director puede editar operaciones cerradas'; end if;
  select * into target from public.operation where id=p_operation_id;
  if target.id is null or target.status <> 'CERRADO' then return 'La operación no está cerrada.'; end if;
  if exists (select 1 from public.statement_operations where operation_id=p_operation_id and active) then
    return 'Esta operación figura en un acta de servicio. Anula el acta antes de editarla.';
  end if;
  if exists (
    select 1 from public.contractor_payroll_periods pp
    join public.operation_assignment oa on oa.contractor_id=pp.contractor_id
    where oa.operation_id=p_operation_id and oa.deleted_at is null and pp.status='CLOSED'
      and target.operation_date between pp.period_start and pp.period_end
  ) then return 'Esta operación afecta una nómina mensual cerrada y no puede editarse.'; end if;
  return null;
end;
$$;

revoke all on function public.update_closed_operation(
  bigint,date,bigint,bigint,bigint,bigint,numeric,numeric,text,jsonb,bigint[])
from public,anon,authenticated;
grant execute on function public.update_closed_operation(
  bigint,date,bigint,bigint,bigint,bigint,numeric,numeric,text,jsonb,bigint[])
to authenticated;
revoke all on function public.get_closed_operation_edit_block(bigint) from public,anon,authenticated;
grant execute on function public.get_closed_operation_edit_block(bigint) to authenticated;
notify pgrst,'reload schema';
