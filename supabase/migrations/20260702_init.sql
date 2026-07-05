-- VISION-004 Initial Schema
-- Supabaseダッシュボード → SQL Editor に貼り付けて実行

-- ① users
create table if not exists public.users (
  id           uuid primary key references auth.users(id) on delete cascade,
  ai_name      text not null,
  ai_reading   text not null,
  display_name text not null default 'User',
  created_at   timestamptz not null default now()
);
alter table public.users enable row level security;

-- ② agents
create table if not exists public.agents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users(id) on delete cascade,
  name          text not null,
  reading       text not null,
  domain        text not null default 'soa',
  icon          text not null default '✨',
  color         text not null default '#F59E0B',
  system_prompt text,
  goal_title    text,
  created_at    timestamptz not null default now()
);
alter table public.agents enable row level security;

-- ③ ideal_self
create table if not exists public.ideal_self (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  statement   text not null,
  core_values text[] not null default '{}',
  created_at  timestamptz not null default now()
);
alter table public.ideal_self enable row level security;

-- ④ conversations
create table if not exists public.conversations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users(id) on delete cascade,
  agent_id   uuid references public.agents(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.conversations enable row level security;

-- ⑤ messages
create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null,
  created_at      timestamptz not null default now()
);
alter table public.messages enable row level security;

-- インデックス（チャット履歴の取得を高速化）
create index if not exists messages_conversation_id_created_at_idx
  on public.messages(conversation_id, created_at asc);

create index if not exists conversations_user_id_idx
  on public.conversations(user_id);

create index if not exists agents_user_id_domain_idx
  on public.agents(user_id, domain);
