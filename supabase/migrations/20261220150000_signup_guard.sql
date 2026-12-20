-- W przerwie technicznej (public.app_status.maintenance) nie da się założyć konta. Przy ćwiczeniu awarii konta są
-- usunięte, więc logowanie w przerwie założyłoby nowe, puste konto, a odtworzenie kopii odmówi wczytania do bazy z kontami.
-- Blokujemy tylko Supabase Auth i inne role – odtworzenie kopii (restore.sh) i migracje działają jako postgres.
-- Migracja jest powtarzalna (ćwiczenie awarii wykonuje migracje ponownie).
create or replace function public.signup_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if session_user <> 'postgres' and exists (select from public.app_status where id = 1 and maintenance) then
    raise exception 'maintenance: zakładanie kont wstrzymane na czas przerwy technicznej' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.signup_guard() from public, anon, authenticated;
drop trigger if exists signup_guard on auth.users;
create trigger signup_guard before insert on auth.users for each row execute function public.signup_guard();
