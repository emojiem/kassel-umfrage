-- Nach setup.sql ausführen, wenn das Admin-Konto in Supabase angelegt ist
-- (Authentication > Users). Nur dieses Konto darf Antworten lesen.
-- Ändern und Löschen bleibt auch für dieses Konto gesperrt.

begin;

create table intern.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table intern.admins enable row level security;

do $$
begin
  insert into intern.admins (user_id)
  select id from auth.users where email = 'emojiem@kassel-umfrage.invalid';
  if not found then
    raise exception 'Das Admin-Konto gibt es noch nicht';
  end if;
end;
$$;

create function intern.ist_admin() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from intern.admins where user_id = (select auth.uid()));
$$;

revoke all on function intern.ist_admin() from public;
grant usage on schema intern to authenticated;
grant execute on function intern.ist_admin() to authenticated;

grant select on public.antworten to authenticated;

create policy "Nur Admin darf lesen"
on public.antworten for select to authenticated
using ((select intern.ist_admin()));

commit;
