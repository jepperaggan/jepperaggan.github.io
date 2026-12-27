-- Bookinger fra raggan.no: kjør én gang i Supabase → SQL Editor. Les dem i Table Editor → bookinger
create table if not exists public.bookinger (
  id      bigint generated always as identity primary key,
  laget   timestamptz not null default now(),
  navn    text not null check (char_length(navn) between 1 and 100),
  epost   text not null check (char_length(epost) between 3 and 200),
  telefon text not null check (char_length(telefon) between 8 and 30),
  event   text not null check (char_length(event) between 1 and 40)
);

-- Siden kan bare legge inn nye. Ingen kan lese, endre eller slette med nøkkelen som ligger åpent på siden
alter table public.bookinger enable row level security;
revoke all on public.bookinger from anon, authenticated;
grant insert (navn, epost, telefon, event) on public.bookinger to anon;
create policy bookinger_ny on public.bookinger for insert to anon with check (true);
