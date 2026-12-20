-- PhytoLog v0.2 — eseguire una sola volta nel SQL Editor del progetto dedicato.
-- La tabella membri si popola separatamente, dopo aver creato i due utenti Auth.
begin;
create table public.phytolog_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 80)
);
create table public.phytolog_archives (
  id text primary key check (id = 'family'),
  revision bigint not null default 0 check (revision >= 0),
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.phytolog_archives (id,payload) values ('family','{"version":1,"plants":[],"events":[],"climate":[]}'::jsonb);
alter table public.phytolog_members enable row level security;
alter table public.phytolog_archives enable row level security;
revoke all on public.phytolog_members, public.phytolog_archives from public, anon, authenticated;
grant select on public.phytolog_members, public.phytolog_archives to authenticated;
create policy "member sees own membership" on public.phytolog_members for select to authenticated using (user_id = (select auth.uid()));
create policy "family members read archive" on public.phytolog_archives for select to authenticated using (exists (select 1 from public.phytolog_members m where m.user_id = (select auth.uid())));
-- Only the narrowly scoped private function writes. The revision prevents silent overwrites between devices.
create schema phytolog_private;
revoke all on schema phytolog_private from public, anon, authenticated;
grant usage on schema phytolog_private to authenticated;
create function phytolog_private.commit_archive(expected_revision bigint, new_payload jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare new_revision bigint;
begin
  if auth.uid() is null or not exists (select 1 from public.phytolog_members m where m.user_id = auth.uid()) then
    raise exception 'Accesso non autorizzato' using errcode = '42501';
  end if;
  if new_payload is null or jsonb_typeof(new_payload) is distinct from 'object' or new_payload->'version' is distinct from '1'::jsonb
    or jsonb_typeof(new_payload->'plants') is distinct from 'array'
    or jsonb_typeof(new_payload->'events') is distinct from 'array'
    or jsonb_typeof(new_payload->'climate') is distinct from 'array'
    or octet_length(new_payload::text) > 5000000 then
    raise exception 'Archivio non valido o troppo grande' using errcode = '22023';
  end if;
  update public.phytolog_archives set payload = new_payload, revision = revision + 1, updated_at = now()
    where id = 'family' and revision = expected_revision returning revision into new_revision;
  if not found then raise exception 'REVISION_CONFLICT' using errcode = '40001'; end if;
  return new_revision;
end;
$$;
revoke all on function phytolog_private.commit_archive(bigint,jsonb) from public, anon, authenticated;
grant execute on function phytolog_private.commit_archive(bigint,jsonb) to authenticated;
-- Public API wrapper is SECURITY INVOKER; privileged code is not in an exposed schema.
create function public.phytolog_commit(expected_revision bigint, new_payload jsonb)
returns bigint language sql security invoker set search_path = '' as $$
  select phytolog_private.commit_archive(expected_revision,new_payload);
$$;
revoke all on function public.phytolog_commit(bigint,jsonb) from public, anon, authenticated;
grant execute on function public.phytolog_commit(bigint,jsonb) to authenticated;
commit;
-- Dopo la creazione dei due utenti in Authentication > Users, copiare i loro UID
-- e sostituire i segnaposto nel seguente comando (da eseguire separatamente):
-- insert into public.phytolog_members(user_id,display_name) values
-- ('UID_ACCOUNT_1'::uuid,'Giacomo'),('UID_ACCOUNT_2'::uuid,'Nome secondo utente');
