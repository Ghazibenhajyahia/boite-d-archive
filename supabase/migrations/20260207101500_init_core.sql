create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'archive_status') then
    create type archive_status as enum ('draft', 'open', 'locked', 'revealed');
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'moderation_state') then
    create type moderation_state as enum ('auto_pass', 'review', 'rejected');
  end if;
end $$;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  pseudo text not null,
  pseudo_norm text not null,
  device_hash text not null,
  trust_score integer not null default 0,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint players_pseudo_len check (char_length(pseudo) between 2 and 24),
  constraint players_pseudo_norm_len check (char_length(pseudo_norm) between 2 and 24)
);

create unique index if not exists players_pseudo_norm_device_idx
  on public.players (pseudo_norm, device_hash);

create table if not exists public.boxes (
  id uuid primary key default gen_random_uuid(),
  season integer not null,
  code text not null unique,
  title text not null,
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  reveal_at timestamptz not null,
  status archive_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint boxes_valid_window check (opens_at < closes_at and closes_at <= reveal_at)
);

create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  box_id uuid not null references public.boxes(id) on delete cascade,
  slug text not null unique,
  order_index integer not null,
  title text not null,
  payload jsonb not null default '{}'::jsonb,
  status archive_status not null default 'draft',
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  reveal_at timestamptz not null,
  version integer not null default 1,
  content_hash text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cases_valid_window check (opens_at < closes_at and closes_at <= reveal_at)
);

create unique index if not exists cases_box_order_idx
  on public.cases (box_id, order_index);

create table if not exists public.suspects (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  code text not null,
  display_name text not null,
  summary text not null,
  order_index integer not null,
  created_at timestamptz not null default now(),
  unique (case_id, code),
  unique (case_id, order_index)
);

create table if not exists public.clues (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  code text not null,
  title text not null,
  body text not null,
  order_index integer not null,
  created_at timestamptz not null default now(),
  unique (case_id, code),
  unique (case_id, order_index)
);

create table if not exists public.case_reveals (
  case_id uuid primary key references public.cases(id) on delete cascade,
  culprit_code text not null,
  key_clue_code text not null,
  reveal_md text not null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_versions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  version integer not null,
  payload jsonb not null default '{}'::jsonb,
  change_note text not null default '',
  created_by text not null default 'system',
  created_at timestamptz not null default now(),
  unique (case_id, version)
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  player_id uuid references public.players(id) on delete set null,
  pseudo_snapshot text not null,
  selected_suspect_code text not null,
  selected_clue_code text not null,
  reasoning text not null,
  submitted_at timestamptz not null default now(),
  ip_hash text not null,
  device_hash text not null,
  spam_score integer not null default 0,
  moderation_state moderation_state not null default 'auto_pass',
  is_late boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  constraint submissions_reasoning_len check (char_length(reasoning) between 80 and 900)
);

create index if not exists submissions_case_time_idx
  on public.submissions (case_id, submitted_at desc);

create index if not exists submissions_player_idx
  on public.submissions (player_id);

create index if not exists submissions_ip_case_idx
  on public.submissions (ip_hash, case_id, submitted_at desc);

create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.moderation_blocklist (
  id bigserial primary key,
  pattern text not null unique,
  severity integer not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.moderation_blocklist (pattern, severity)
values
  ('اسم حقيقي', 2),
  ('اتهام مباشر', 2),
  ('doxx', 3)
on conflict (pattern) do nothing;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.increment_rate_limit(
  p_key text,
  p_window_start timestamptz
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count integer;
begin
  insert into public.rate_limits (key, window_start, count, updated_at)
  values (p_key, p_window_start, 1, now())
  on conflict (key)
  do update set
    count = public.rate_limits.count + 1,
    updated_at = now()
  returning count into new_count;

  return new_count;
end;
$$;

drop trigger if exists trg_players_touch on public.players;
create trigger trg_players_touch
before update on public.players
for each row execute procedure public.touch_updated_at();

drop trigger if exists trg_boxes_touch on public.boxes;
create trigger trg_boxes_touch
before update on public.boxes
for each row execute procedure public.touch_updated_at();

drop trigger if exists trg_cases_touch on public.cases;
create trigger trg_cases_touch
before update on public.cases
for each row execute procedure public.touch_updated_at();

drop trigger if exists trg_case_reveals_touch on public.case_reveals;
create trigger trg_case_reveals_touch
before update on public.case_reveals
for each row execute procedure public.touch_updated_at();

create or replace function public.refresh_content_states(run_at timestamptz default now())
returns table (
  entity text,
  transitioned_to archive_status,
  affected integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  changed integer := 0;
begin
  update public.boxes
  set status = 'revealed'
  where status <> 'revealed'
    and reveal_at <= run_at;
  get diagnostics changed = row_count;
  return query select 'boxes'::text, 'revealed'::archive_status, changed;

  update public.boxes
  set status = 'locked'
  where status in ('draft', 'open')
    and closes_at <= run_at
    and reveal_at > run_at;
  get diagnostics changed = row_count;
  return query select 'boxes'::text, 'locked'::archive_status, changed;

  update public.boxes
  set status = 'open'
  where status = 'draft'
    and opens_at <= run_at
    and closes_at > run_at;
  get diagnostics changed = row_count;
  return query select 'boxes'::text, 'open'::archive_status, changed;

  update public.cases
  set status = 'revealed'
  where status <> 'revealed'
    and reveal_at <= run_at;
  get diagnostics changed = row_count;
  return query select 'cases'::text, 'revealed'::archive_status, changed;

  update public.cases
  set status = 'locked'
  where status in ('draft', 'open')
    and closes_at <= run_at
    and reveal_at > run_at;
  get diagnostics changed = row_count;
  return query select 'cases'::text, 'locked'::archive_status, changed;

  update public.cases
  set status = 'open'
  where status = 'draft'
    and opens_at <= run_at
    and closes_at > run_at;
  get diagnostics changed = row_count;
  return query select 'cases'::text, 'open'::archive_status, changed;

  update public.case_reveals cr
  set published_at = run_at
  from public.cases c
  where c.id = cr.case_id
    and c.status = 'revealed'
    and cr.published_at is null;
end;
$$;

revoke all on public.submissions from anon, authenticated;
revoke all on public.players from anon, authenticated;
revoke all on public.rate_limits from anon, authenticated;
revoke all on public.case_versions from anon, authenticated;
revoke all on public.moderation_blocklist from anon, authenticated;

grant select on public.boxes to anon, authenticated;
grant select on public.cases to anon, authenticated;
grant select on public.suspects to anon, authenticated;
grant select on public.clues to anon, authenticated;
grant select on public.case_reveals to anon, authenticated;

alter table public.players enable row level security;
alter table public.boxes enable row level security;
alter table public.cases enable row level security;
alter table public.suspects enable row level security;
alter table public.clues enable row level security;
alter table public.case_reveals enable row level security;
alter table public.submissions enable row level security;
alter table public.case_versions enable row level security;
alter table public.rate_limits enable row level security;
alter table public.moderation_blocklist enable row level security;

drop policy if exists "public_read_boxes" on public.boxes;
create policy "public_read_boxes"
  on public.boxes
  for select
  using (status in ('open', 'locked', 'revealed'));

drop policy if exists "public_read_cases" on public.cases;
create policy "public_read_cases"
  on public.cases
  for select
  using (status in ('open', 'locked', 'revealed'));

drop policy if exists "public_read_suspects" on public.suspects;
create policy "public_read_suspects"
  on public.suspects
  for select
  using (
    exists (
      select 1
      from public.cases c
      where c.id = suspects.case_id
        and c.status in ('open', 'locked', 'revealed')
    )
  );

drop policy if exists "public_read_clues" on public.clues;
create policy "public_read_clues"
  on public.clues
  for select
  using (
    exists (
      select 1
      from public.cases c
      where c.id = clues.case_id
        and c.status in ('open', 'locked', 'revealed')
    )
  );

drop policy if exists "public_read_reveals" on public.case_reveals;
create policy "public_read_reveals"
  on public.case_reveals
  for select
  using (
    exists (
      select 1
      from public.cases c
      where c.id = case_reveals.case_id
        and c.status = 'revealed'
    )
  );

revoke all on function public.increment_rate_limit(text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.increment_rate_limit(text, timestamptz)
  to service_role;

revoke all on function public.refresh_content_states(timestamptz)
  from public, anon, authenticated;
grant execute on function public.refresh_content_states(timestamptz)
  to service_role;
