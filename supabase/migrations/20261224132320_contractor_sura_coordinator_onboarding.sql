-- Existing contractors use SURA; new contractor drafts inherit this default.
update public.contractor
set arl = 'SURA'
where arl is distinct from 'SURA';

alter table public.contractor
  alter column arl set default 'SURA';

-- Coordinators can read onboarding status in Personal, without write access.
drop policy if exists contractor_onboarding_invites_director_read
  on public.contractor_onboarding_invites;
create policy contractor_onboarding_invites_internal_read
on public.contractor_onboarding_invites
for select to authenticated
using (public.has_role('DIRECTOR') or public.has_role('COORDINATOR'));
