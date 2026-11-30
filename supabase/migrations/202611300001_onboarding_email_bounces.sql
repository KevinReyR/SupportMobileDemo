alter table public.contractor_onboarding_invites
  add column if not exists resend_email_id text,
  add column if not exists email_send_status text,
  add column if not exists email_bounced_at timestamptz,
  add column if not exists email_bounce_reason text;

alter table public.contractor_onboarding_invites
  drop constraint if exists contractor_onboarding_invites_email_send_status_check;
alter table public.contractor_onboarding_invites
  add constraint contractor_onboarding_invites_email_send_status_check
  check (email_send_status in ('PENDING', 'ACCEPTED', 'FAILED'));

create unique index if not exists contractor_onboarding_invites_resend_email_id_idx
  on public.contractor_onboarding_invites(resend_email_id)
  where resend_email_id is not null;

-- The API inserts the invitation before sending, but only a confirmed send
-- may supersede an earlier working link. Lock the contractor across sends.
create or replace function public.confirm_contractor_onboarding_email(
  p_invite_id uuid,
  p_resend_email_id text
) returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_invite public.contractor_onboarding_invites%rowtype;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Not authorized';
  end if;
  if nullif(btrim(p_resend_email_id), '') is null then
    raise exception 'Resend email id is required';
  end if;

  select * into v_invite from public.contractor_onboarding_invites
    where id = p_invite_id;
  if not found then raise exception 'Invitation not found'; end if;
  perform 1 from public.contractor where id = v_invite.contractor_id for update;
  select * into v_invite from public.contractor_onboarding_invites
    where id = p_invite_id for update;

  if v_invite.email_send_status = 'FAILED'
     or (v_invite.resend_email_id is not null and v_invite.resend_email_id <> p_resend_email_id) then
    raise exception 'Invitation cannot be confirmed';
  end if;

  update public.contractor_onboarding_invites
  set resend_email_id = p_resend_email_id,
      email_send_status = 'ACCEPTED',
      sent_at = coalesce(sent_at, public.colombia_now())
  where id = p_invite_id;

  if exists (
    select 1 from public.contractor_onboarding_invites newer
    where newer.contractor_id = v_invite.contractor_id
      and newer.email_send_status = 'ACCEPTED'
      and (newer.created_at, newer.id) > (v_invite.created_at, v_invite.id)
  ) then
    update public.contractor_onboarding_invites set status = 'EXPIRED'
      where id = p_invite_id and status in ('PENDING', 'DATA_SUBMITTED');
  else
    update public.contractor_onboarding_invites set status = 'EXPIRED'
      where contractor_id = v_invite.contractor_id
        and id <> p_invite_id
        and status in ('PENDING', 'DATA_SUBMITTED')
        and (created_at, id) < (v_invite.created_at, v_invite.id);
  end if;
end;
$$;

revoke all on function public.confirm_contractor_onboarding_email(uuid, text) from public, anon, authenticated;
grant execute on function public.confirm_contractor_onboarding_email(uuid, text) to service_role;

notify pgrst, 'reload schema';
