-- DAILY TRACKER sync table. Run this ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
-- Only needed if you want the Daily Tracker to sync between devices. The app works fully without it.
--
-- What it does: creates ONE new table, public.dt_sync. Nothing existing is changed or read.
-- What is stored in it: scrambled (end-to-end encrypted) blobs. The passphrase that unscrambles them
-- never leaves your devices, so even someone with full access to this database sees only noise.
-- Only the signed-in owner can read or write their rows.

create table if not exists public.dt_sync (
  user_id uuid   not null default auth.uid() references auth.users (id) on delete cascade,
  id      text   not null check (char_length(id) <= 40),
  blob    text   not null check (octet_length(blob) <= 4000000),
  u       bigint not null default 1,
  primary key (user_id, id)
);

alter table public.dt_sync enable row level security;

drop policy if exists "own rows" on public.dt_sync;
create policy "own rows" on public.dt_sync
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
