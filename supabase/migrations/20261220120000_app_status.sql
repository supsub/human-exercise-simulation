-- Przerwa techniczna (np. ćwiczenie awarii bazy – tools/backup/drill.sh): jeden wiersz z flagą maintenance.
-- Czytają go wszyscy (także niezalogowani), zmienia tylko właściciel bazy (rola postgres, nie aplikacja).
-- W przerwie aplikacja pokazuje baner i nic nie wysyła na konto – zmiany czekają w telefonie (src/sync.js).
-- Migracja jest powtarzalna: ćwiczenie awarii wykonuje wszystkie migracje ponownie po usunięciu tabeli user_data.
create table if not exists public.app_status (
  id int primary key default 1 check (id = 1),
  maintenance boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.app_status (id) values (1) on conflict do nothing;
alter table public.app_status enable row level security;
drop policy if exists "status – odczyt dla wszystkich" on public.app_status;
create policy "status – odczyt dla wszystkich" on public.app_status for select to anon, authenticated using (true);
grant select on table public.app_status to anon, authenticated;
revoke insert, update, delete, truncate on table public.app_status from anon, authenticated;
-- zmiana flagi dociera do otwartych aplikacji od razu (Supabase Realtime)
do $$ begin
  if not exists (select from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_status') then
    alter publication supabase_realtime add table public.app_status;
  end if;
end $$;
