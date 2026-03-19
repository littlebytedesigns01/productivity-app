-- Phase 1 Schema: Auth, Tasks, Timer, Dashboard

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ─── user_profiles ────────────────────────────────────────────
create table if not exists public.user_profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  name        text not null default '',
  username    text unique,
  avatar_url  text,
  bio         text,
  goals       text[] default '{}',
  created_at  timestamptz default now()
);

-- ─── user_preferences ─────────────────────────────────────────
create table if not exists public.user_preferences (
  user_id                  uuid primary key references auth.users(id) on delete cascade,
  travel_mode              text default 'walking' check (travel_mode in ('car','transit','walking','cycling')),
  maps_app                 text default 'google' check (maps_app in ('google','apple')),
  completion_sound         text default 'chime',
  sound_volume             numeric default 0.8,
  encouragements_enabled   boolean default true,
  weekly_review_enabled    boolean default true,
  theme                    text default 'light' check (theme in ('light','dark')),
  font_scale               text default 'md' check (font_scale in ('sm','md','lg','xl')),
  reduce_motion            boolean default false,
  calm_mode_task_ids       text[] default '{}'
);

-- ─── categories ───────────────────────────────────────────────
create table if not exists public.categories (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  colour      text not null default '#D97757',
  created_at  timestamptz default now(),
  unique(user_id, name)
);

-- ─── tasks ────────────────────────────────────────────────────
create table if not exists public.tasks (
  id                  uuid primary key default uuid_generate_v4(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  title               text not null,
  description         text,
  due_date            date,
  priority            text not null default 'medium' check (priority in ('high','medium','low')),
  estimated_duration  integer, -- minutes
  category_id         uuid references public.categories(id) on delete set null,
  completed_at        timestamptz,
  is_recurring        boolean default false,
  recurrence_rule     text,
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);

create index if not exists tasks_user_id_due_date on public.tasks(user_id, due_date);
create index if not exists tasks_user_id_completed on public.tasks(user_id, completed_at);

-- Auto-update updated_at
create or replace function update_updated_at()
returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;

drop trigger if exists tasks_updated_at on public.tasks;
create trigger tasks_updated_at before update on public.tasks
  for each row execute function update_updated_at();

-- ─── subtasks ─────────────────────────────────────────────────
create table if not exists public.subtasks (
  id           uuid primary key default uuid_generate_v4(),
  task_id      uuid not null references public.tasks(id) on delete cascade,
  title        text not null,
  completed_at timestamptz,
  sort_order   integer default 0
);

-- ─── time_logs ────────────────────────────────────────────────
create table if not exists public.time_logs (
  id               uuid primary key default uuid_generate_v4(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  task_id          uuid references public.tasks(id) on delete set null,
  started_at       timestamptz not null default now(),
  ended_at         timestamptz,
  duration_seconds integer
);

create index if not exists time_logs_user_id on public.time_logs(user_id, started_at desc);

-- ─── streaks ──────────────────────────────────────────────────
create table if not exists public.streaks (
  user_id              uuid primary key references auth.users(id) on delete cascade,
  current_streak       integer default 0,
  longest_streak       integer default 0,
  last_completed_date  date
);

-- ─── achievements ─────────────────────────────────────────────
create table if not exists public.achievements (
  id           uuid primary key default uuid_generate_v4(),
  name         text not null,
  description  text,
  icon_url     text,
  trigger_rule text
);

create table if not exists public.user_achievements (
  user_id        uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  unlocked_at    timestamptz default now(),
  primary key (user_id, achievement_id)
);

-- ─── Seed achievements ────────────────────────────────────────
insert into public.achievements (name, description, trigger_rule) values
  ('First step',      'Completed your very first task',            'tasks_completed = 1'),
  ('On a roll',       'Completed 10 tasks',                        'tasks_completed = 10'),
  ('Century',         'Completed 100 tasks',                       'tasks_completed = 100'),
  ('Week warrior',    '7-day streak',                              'streak = 7'),
  ('Month master',    '30-day streak',                             'streak = 30'),
  ('Time tracker',    'Logged your first timer session',           'time_logs = 1'),
  ('Deep work',       'Logged 2+ hours in a single day',          'daily_hours >= 2'),
  ('Early bird',      'Completed a task before 9am',              'completed_before_9am'),
  ('Consistent',      'Completed tasks 5 days in a row',          'streak = 5')
on conflict do nothing;

-- ─── Row Level Security ───────────────────────────────────────
alter table public.user_profiles     enable row level security;
alter table public.user_preferences  enable row level security;
alter table public.categories        enable row level security;
alter table public.tasks             enable row level security;
alter table public.subtasks          enable row level security;
alter table public.time_logs         enable row level security;
alter table public.streaks           enable row level security;
alter table public.user_achievements enable row level security;

-- user_profiles
create policy "Users manage own profile" on public.user_profiles
  for all using (auth.uid() = id);

-- user_preferences
create policy "Users manage own preferences" on public.user_preferences
  for all using (auth.uid() = user_id);

-- categories
create policy "Users manage own categories" on public.categories
  for all using (auth.uid() = user_id);

-- tasks
create policy "Users manage own tasks" on public.tasks
  for all using (auth.uid() = user_id);

-- subtasks (via task ownership)
create policy "Users manage subtasks of own tasks" on public.subtasks
  for all using (
    exists (select 1 from public.tasks where tasks.id = subtasks.task_id and tasks.user_id = auth.uid())
  );

-- time_logs
create policy "Users manage own time logs" on public.time_logs
  for all using (auth.uid() = user_id);

-- streaks
create policy "Users manage own streaks" on public.streaks
  for all using (auth.uid() = user_id);

-- user_achievements
create policy "Users view own achievements" on public.user_achievements
  for all using (auth.uid() = user_id);

-- achievements (public read)
create policy "Anyone can read achievements" on public.achievements
  for select using (true);

-- ─── Auto-create profile on signup ───────────────────────────
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.user_profiles (id, name, username)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', ''),
    coalesce(split_part(new.email, '@', 1), new.id::text)
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;

  insert into public.streaks (user_id) values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
