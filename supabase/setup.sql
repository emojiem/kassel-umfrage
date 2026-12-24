-- Einmal komplett im Supabase "SQL Editor" ausführen.
-- Besucher dürfen danach nur Antworten hinzufügen: nicht lesen, ändern oder löschen.

begin;

create table public.antworten (
  id uuid primary key default gen_random_uuid(),
  tag date not null default (now() at time zone 'Europe/Berlin')::date,
  alter_gruppe text not null check (alter_gruppe in ('16 bis 17', '18 bis 21', '22 bis 27', '28 bis 35', 'über 35')),
  geschlecht text check (geschlecht in ('weiblich', 'männlich', 'divers', 'keine Angabe')),
  zuletzt_unterwegs text,
  ausgegeben text check (ausgegeben in ('unter 5 €', '5 bis 10 €', '10 bis 20 €', 'über 20 €')),
  fehlt text,
  levels_gamer text check (levels_gamer in ('ja, gerne wieder', 'ja, nicht nochmal', 'nein')),
  levels_gamer_warum text,
  nutzen text[] check (
    cardinality(nutzen) between 1 and 6
    and array_position(nutzen, null) is null
    and nutzen <@ array['Billard', 'PlayStation', 'Brettspiele', 'Café', 'Turniere und Events', 'Karaoke', 'nichts davon']
    and (cardinality(nutzen) = 1 or not ('nichts davon' = any (nutzen)))
  ),
  wann text check (wann in ('nachmittags', '18 bis 22 Uhr', 'nach 22 Uhr', 'nur am Wochenende')),
  preis_ps_stunde numeric(5, 2) check (preis_ps_stunde between 0 and 100),
  raucherraum text check (raucherraum in ('wichtig', 'egal', 'stört mich')),
  ohne_alkohol text check (ohne_alkohol in ('besser', 'egal', 'würde mich abhalten')),
  abhalten text,
  constraint raucherraum_nur_ab_18 check (raucherraum is null or alter_gruppe <> '16 bis 17'),
  constraint texte_kurz check (
    coalesce(char_length(zuletzt_unterwegs), 0) <= 500
    and coalesce(char_length(fehlt), 0) <= 500
    and coalesce(char_length(levels_gamer_warum), 0) <= 500
    and coalesce(char_length(abhalten), 0) <= 500
  ),
  constraint keine_kontaktdaten check (
    concat_ws(' | ', zuletzt_unterwegs, fehlt, levels_gamer_warum, abhalten)
      !~ '[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+'
    and concat_ws(' | ', zuletzt_unterwegs, fehlt, levels_gamer_warum, abhalten)
      !~ '(^|[^0-9])(\+|00?)[1-9][0-9[:space:]/()-]{6,}[0-9]'
  )
);

-- Spamschutz ohne Tracking: höchstens 60 Antworten pro Minute, für alle zusammen.
create schema if not exists intern;
revoke all on schema intern from public;

create table intern.minuten_zaehler (
  minute timestamptz primary key,
  anzahl integer not null
);
alter table intern.minuten_zaehler enable row level security;

create function intern.vor_dem_speichern() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  aktuelle_anzahl integer;
begin
  delete from intern.minuten_zaehler where minute < now() - interval '1 hour';

  insert into intern.minuten_zaehler as z (minute, anzahl)
  values (date_trunc('minute', now()), 1)
  on conflict (minute) do update set anzahl = z.anzahl + 1
  returning z.anzahl into aktuelle_anzahl;

  if aktuelle_anzahl > 60 then
    raise exception 'Zu viele Antworten in dieser Minute' using errcode = 'PT429';
  end if;

  -- Zeichen am Anfang entfernen, die Excel als Formel ausführen könnte.
  new.zuletzt_unterwegs := nullif(ltrim(new.zuletzt_unterwegs, E'=+-@ \t\r\n'), '');
  new.fehlt := nullif(ltrim(new.fehlt, E'=+-@ \t\r\n'), '');
  new.levels_gamer_warum := nullif(ltrim(new.levels_gamer_warum, E'=+-@ \t\r\n'), '');
  new.abhalten := nullif(ltrim(new.abhalten, E'=+-@ \t\r\n'), '');
  return new;
end;
$$;

revoke all on function intern.vor_dem_speichern() from public;

create trigger vor_dem_speichern
before insert on public.antworten
for each row execute function intern.vor_dem_speichern();

-- Rechte: erst alles wegnehmen, dann nur das Hinzufügen erlauben.
alter table public.antworten enable row level security;
revoke all on public.antworten from public, anon, authenticated;

grant insert (
  id, alter_gruppe, geschlecht, zuletzt_unterwegs, ausgegeben, fehlt, levels_gamer,
  levels_gamer_warum, nutzen, wann, preis_ps_stunde, raucherraum, ohne_alkohol, abhalten
) on public.antworten to anon;

create policy "Besucher duerfen nur hinzufuegen"
on public.antworten for insert to anon
with check (true);

commit;
