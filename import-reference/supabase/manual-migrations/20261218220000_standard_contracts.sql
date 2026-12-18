-- Zentraler Standardvertrag je Beschäftigungsart (Einstellungen → Verträge).
-- Fehlt eine Zeile, gilt der im Portal mitgelieferte Originaltext.
-- Der Text enthält nur Platzhalter, keine Firmen- oder Personendaten; geschrieben wird
-- ausschließlich über die Admin-Serverfunktion (service_role).
begin;
create table if not exists public.standard_contracts (
  employment_type text primary key check (employment_type in ('minijob', 'teilzeit', 'vollzeit')),
  content text not null check (length(btrim(content)) > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
grant select on public.standard_contracts to anon, authenticated;
grant all on public.standard_contracts to service_role;
alter table public.standard_contracts enable row level security;
drop policy if exists "Standardvertrag lesen" on public.standard_contracts;
create policy "Standardvertrag lesen" on public.standard_contracts
  for select to anon, authenticated using (true);
commit;
