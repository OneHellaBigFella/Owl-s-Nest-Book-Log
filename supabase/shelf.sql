-- Shelf: per-user reading data.
-- Run once in your Supabase project: Dashboard -> SQL Editor -> New query -> paste -> Run. Safe to run again.
-- Tables are prefixed shelf_ so they sit next to your other apps' tables without clashing.
--
-- Every table is owned by a user (user_id) and protected by Row Level Security:
-- a signed-in user can only ever see, add, change or delete their own rows,
-- enforced by Postgres itself, not just by the app.

create table if not exists public.shelf_books (
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id             uuid not null default gen_random_uuid(),
  created_at     timestamptz not null default clock_timestamp(),
  title          text not null check (char_length(title) between 1 and 500),
  subtitle       text not null default '' check (char_length(subtitle) <= 500),
  authors        text[] not null default '{}',
  isbn13         text not null default '' check (char_length(isbn13) <= 20),
  isbn10         text not null default '' check (char_length(isbn10) <= 20),
  openlibrary_work_key    text not null default '' check (char_length(openlibrary_work_key) <= 100),
  openlibrary_edition_key text not null default '' check (char_length(openlibrary_edition_key) <= 100),
  cover_url      text not null default '' check (char_length(cover_url) <= 1000),
  format         text check (format in ('Book', 'Ebook', 'Audiobook')),
  binding        text not null default '' check (char_length(binding) <= 100),
  pages          integer check (pages between 0 and 100000),
  publish_year   integer check (publish_year between 0 and 3000),
  publisher      text not null default '' check (char_length(publisher) <= 500),
  language       text not null default '' check (char_length(language) <= 50),
  tags           text[] not null default '{}',
  lists          text[] not null default '{}',
  status         text check (status in ('Want to Read', 'Currently Reading', 'Paused', 'Read', 'Did Not Finish')),
  rating         numeric(2, 1) check (rating between 0 and 5),
  date_added     date,
  date_started   date,
  date_finished  date,
  review         text not null default '' check (char_length(review) <= 20000),
  private_notes  text not null default '' check (char_length(private_notes) <= 20000),
  source         text check (source in ('openlibrary', 'custom', 'import')),
  updated_at     timestamptz,
  primary key (user_id, id)
);

create table if not exists public.shelf_reads (
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id             uuid not null default gen_random_uuid(),
  created_at     timestamptz not null default clock_timestamp(),
  book_id        uuid not null,
  date_started   date,
  date_finished  date,
  status         text check (status in ('Currently Reading', 'Paused', 'Read', 'Did Not Finish')),
  primary key (user_id, id),
  foreign key (user_id, book_id) references public.shelf_books (user_id, id) on delete cascade
);

create table if not exists public.shelf_sessions (
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id               uuid not null default gen_random_uuid(),
  created_at       timestamptz not null default clock_timestamp(),
  book_id          uuid not null,
  started_at       timestamptz,
  ended_at         timestamptz,
  duration_minutes numeric check (duration_minutes between 0 and 100000),
  start_page       integer check (start_page between 0 and 100000),
  end_page         integer check (end_page between 0 and 100000),
  pages_read       integer check (pages_read between 0 and 100000),
  location         text not null default '' check (char_length(location) <= 500),
  note             text not null default '' check (char_length(note) <= 20000),
  primary key (user_id, id),
  foreign key (user_id, book_id) references public.shelf_books (user_id, id) on delete cascade
);

create table if not exists public.shelf_settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key     text not null check (char_length(key) between 1 and 100),
  value   text not null default '' check (char_length(value) <= 1000),
  primary key (user_id, key)
);

create index if not exists shelf_books_user_created_idx    on public.shelf_books (user_id, created_at);
create index if not exists shelf_reads_user_book_idx       on public.shelf_reads (user_id, book_id);
create index if not exists shelf_sessions_user_book_idx    on public.shelf_sessions (user_id, book_id);
create index if not exists shelf_sessions_user_started_idx on public.shelf_sessions (user_id, started_at);

-- Row Level Security: own rows only.
alter table public.shelf_books    enable row level security;
alter table public.shelf_reads    enable row level security;
alter table public.shelf_sessions enable row level security;
alter table public.shelf_settings enable row level security;

do $$
declare t text;
begin
  foreach t in array array['shelf_books', 'shelf_reads', 'shelf_sessions', 'shelf_settings'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    -- Signed-out visitors (the "anon" role) get nothing at all.
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
