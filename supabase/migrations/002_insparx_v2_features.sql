-- InsparX v2 Features Migration (Idempotent)
-- Safe to re-run multiple times in Supabase SQL Editor.

alter table public.insparx_users
  add column if not exists upi_id text;

alter table public.insparx_claims
  add column if not exists trigger_key text,
  add column if not exists trigger_evidence jsonb,
  add column if not exists review_required boolean not null default false;

create unique index if not exists insparx_claims_user_trigger_key_unique_idx
  on public.insparx_claims (user_id, trigger_key)
  where trigger_key is not null and trigger_key <> '';

create table if not exists public.insparx_notifications (
  id uuid primary key,
  user_id uuid not null references public.insparx_users(id) on delete cascade,
  type text not null check (type in ('CLAIM', 'PAYOUT', 'WEATHER', 'POLICY', 'SYSTEM')),
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists insparx_notifications_user_created_idx
  on public.insparx_notifications (user_id, created_at desc);

create table if not exists public.insparx_audit_logs (
  id uuid primary key,
  actor_user_id uuid not null references public.insparx_users(id) on delete cascade,
  actor_email text,
  action text not null,
  target_type text not null,
  target_id text,
  summary text not null,
  meta jsonb,
  created_at timestamptz not null default now()
);

create index if not exists insparx_audit_logs_created_idx
  on public.insparx_audit_logs (created_at desc);

alter table public.insparx_notifications enable row level security;
alter table public.insparx_audit_logs enable row level security;

grant usage on schema public to service_role;
grant all on table public.insparx_notifications, public.insparx_audit_logs to service_role;
