-- Twelve calendar months of closed-operation sales for the Director dashboard.
create or replace function public.get_director_monthly_sales(
  p_client_id bigint default null,
  p_area_id bigint default null,
  p_operation_type text default null
)
returns table(month_start date, sale_total numeric)
language plpgsql
stable
security definer
set search_path = public, analytics
as $$
declare
  current_day date := public.colombia_today();
  first_month date := (date_trunc('month', current_day::timestamp) - interval '11 months')::date;
begin
  if not public.is_active_user() then
    raise exception 'Usuario inactivo';
  end if;
  if not public.has_role('DIRECTOR') then
    raise exception 'No autorizado';
  end if;

  return query
  with months as (
    select series.month::date as month_start
    from generate_series(first_month, date_trunc('month', current_day::timestamp), interval '1 month') as series(month)
  ), sales as (
    select date_trunc('month', f.report_date::timestamp)::date as month_start,
      sum(f.sale_total) as sale_total
    from analytics.finance_daily f
    where f.report_date between first_month and current_day
      and (p_client_id is null or f.client_id = p_client_id)
      and (p_area_id is null or f.area_id = p_area_id)
      and (p_operation_type is null or f.operation_type = p_operation_type)
    group by 1
  )
  select months.month_start, coalesce(sales.sale_total, 0)
  from months
  left join sales on sales.month_start = months.month_start
  order by months.month_start;
end;
$$;

revoke execute on function public.get_director_monthly_sales(bigint,bigint,text) from public, anon;
grant execute on function public.get_director_monthly_sales(bigint,bigint,text) to authenticated;

comment on function public.get_director_monthly_sales(bigint,bigint,text)
  is 'Director-only monthly sales for the latest 12 calendar months, including the current partial month.';

notify pgrst, 'reload schema';
