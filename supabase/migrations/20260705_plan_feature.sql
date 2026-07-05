-- VISION-004 Plan Feature Migration
-- 既存テーブル（users/agents/ideal_self/conversations/messages）は触らない
-- 新規テーブル3本を追加するだけ

-- ① goals
create table if not exists public.goals (
  id         uuid    primary key default gen_random_uuid(),
  user_id    uuid    not null references public.users(id) on delete cascade,
  title      text    not null,
  domain     text    not null default 'custom',
  created_at timestamptz not null default now()
);
alter table public.goals enable row level security;
create policy "goals_user" on public.goals
  for all using (user_id = auth.uid());
create index if not exists goals_user_id_idx on public.goals(user_id);

-- ② todos
create table if not exists public.todos (
  id           uuid    primary key default gen_random_uuid(),
  user_id      uuid    not null references public.users(id) on delete cascade,
  agent_id     uuid    references public.agents(id) on delete set null,
  goal_id      uuid    references public.goals(id) on delete set null,
  title        text    not null,
  completed    boolean not null default false,
  due_date     date,
  created_by   text    not null default 'user',
  completed_at timestamptz,
  created_at   timestamptz not null default now()
);
alter table public.todos enable row level security;
create policy "todos_user" on public.todos
  for all using (user_id = auth.uid());
create index if not exists todos_user_id_due_date_idx
  on public.todos(user_id, completed, due_date);

-- ③ calendar_events
create table if not exists public.calendar_events (
  id         uuid    primary key default gen_random_uuid(),
  user_id    uuid    not null references public.users(id) on delete cascade,
  goal_id    uuid    references public.goals(id) on delete set null,
  title      text    not null,
  date       date    not null,
  start_time time,
  end_time   time,
  all_day    boolean not null default false,
  created_by text    not null default 'user',
  created_at timestamptz not null default now()
);
alter table public.calendar_events enable row level security;
create policy "calendar_user" on public.calendar_events
  for all using (user_id = auth.uid());
create index if not exists calendar_events_user_id_date_idx
  on public.calendar_events(user_id, date asc);
