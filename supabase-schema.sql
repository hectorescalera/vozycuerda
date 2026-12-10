begin;

-- IDs text mantienen los identificadores actuales del repertorio.
-- La lectura pública permite enlaces compartidos; las escrituras siempre requieren al dueño.
create table if not exists public.songs (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.setlists (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists songs_updated_at_idx on public.songs (updated_at);
create index if not exists setlists_updated_at_idx on public.setlists (updated_at);

alter table public.songs enable row level security;
alter table public.setlists enable row level security;

grant usage on schema public to anon, authenticated;
revoke all on table public.songs, public.setlists from anon, authenticated;
grant select on table public.songs, public.setlists to anon, authenticated;
grant insert, update on table public.songs, public.setlists to authenticated;

drop policy if exists "Public can read songs" on public.songs;
create policy "Public can read songs"
  on public.songs for select
  to anon, authenticated
  using (true);

drop policy if exists "Owners can insert songs" on public.songs;
create policy "Owners can insert songs"
  on public.songs for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Owners can update songs" on public.songs;
create policy "Owners can update songs"
  on public.songs for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Public can read setlists" on public.setlists;
create policy "Public can read setlists"
  on public.setlists for select
  to anon, authenticated
  using (true);

drop policy if exists "Owners can insert setlists" on public.setlists;
create policy "Owners can insert setlists"
  on public.setlists for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Owners can update setlists" on public.setlists;
create policy "Owners can update setlists"
  on public.setlists for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

commit;
