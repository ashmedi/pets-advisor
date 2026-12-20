-- Chat conversations, stored for 90 days for analysis, and the geocoding cache.
create table public.chat_conversations (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  lang          text not null check (lang in ('pl','en')),
  timezone      text not null,
  ai_provider   text not null,
  ai_model      text not null,
  test_mode     boolean not null
);

create table public.chat_messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references public.chat_conversations(id) on delete cascade,
  created_at       timestamptz not null default now(),
  role             text not null check (role in ('user','assistant','tool')),
  content          text,                 -- message text (user / assistant)
  tool_name        text,
  tool_args        jsonb,                -- coordinates rounded to 2 decimals
  tool_result      jsonb,                -- returned vet ids, distances, error code; no contact details
  input_tokens     integer,
  output_tokens    integer,
  location_shared  boolean not null default false
);

create index chat_messages_conversation_idx on public.chat_messages (conversation_id, id);
create index chat_messages_created_idx      on public.chat_messages (created_at);

create table public.geocode_cache (
  query_key     text primary key,
  display_name  text,
  latitude      double precision,
  longitude     double precision,
  found         boolean not null,
  created_at    timestamptz not null default now()
);

alter table public.chat_conversations enable row level security;
alter table public.chat_messages      enable row level security;
alter table public.geocode_cache      enable row level security;

-- Only the server (service role) has access.
grant select, insert, update, delete
  on public.chat_conversations, public.chat_messages, public.geocode_cache
  to service_role;

-- Retention: daily at 03:00 UTC.
create extension if not exists pg_cron;

select cron.schedule(
  'delete-old-chat-data',
  '0 3 * * *',
  $job$
    delete from public.chat_conversations where created_at < now() - interval '90 days';
    delete from public.geocode_cache where created_at < now() - interval '30 days';
  $job$
);
