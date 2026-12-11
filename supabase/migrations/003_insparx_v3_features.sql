-- InsparX v3 Features Migration (Idempotent)
-- Safe to re-run multiple times in Supabase SQL Editor.

alter table public.insparx_users drop constraint if exists insparx_users_role_check;
alter table public.insparx_users
  add constraint insparx_users_role_check check (role in ('worker', 'admin', 'partner'));

alter table public.insparx_users
  add column if not exists nominee jsonb,
  add column if not exists referral_code text,
  add column if not exists referred_by_user_id text,
  add column if not exists referral_rewarded boolean not null default false,
  add column if not exists device_fingerprint text,
  add column if not exists last_ip text,
  add column if not exists payouts_frozen boolean not null default false,
  add column if not exists payouts_frozen_reason text,
  add column if not exists leaderboard_opt_in boolean not null default false,
  add column if not exists partner_id text,
  add column if not exists safety_streak_weeks integer not null default 0,
  add column if not exists safety_badges text[] not null default '{}';

create unique index if not exists insparx_users_referral_code_unique_idx
  on public.insparx_users (referral_code)
  where referral_code is not null and referral_code <> '';

alter table public.insparx_policies
  add column if not exists billing_mode text not null default 'weekly',
  add column if not exists hourly_rate numeric not null default 1.6,
  add column if not exists safety_discount numeric not null default 0,
  add column if not exists deduct_unpaid_from_payout boolean not null default false,
  add column if not exists unpaid_premium_balance numeric not null default 0,
  add column if not exists last_billed_week_key text,
  add column if not exists auto_pay_mandate jsonb;

alter table public.insparx_claims
  add column if not exists evidence_photos jsonb,
  add column if not exists ai_verification jsonb,
  add column if not exists fraud_score numeric not null default 0,
  add column if not exists fraud_signals jsonb,
  add column if not exists hospital_days integer,
  add column if not exists rule_version_id text,
  add column if not exists rule_snapshot jsonb;

create table if not exists public.insparx_shifts (
  id uuid primary key,
  user_id uuid not null references public.insparx_users(id) on delete cascade,
  city text not null,
  start_time timestamptz not null,
  end_time timestamptz,
  status text not null check (status in ('ACTIVE', 'ENDED', 'AUTO_ENDED')),
  minutes integer not null default 0,
  billed_amount numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists insparx_shifts_user_start_idx
  on public.insparx_shifts (user_id, start_time desc);

create table if not exists public.insparx_wallet_entries (
  id uuid primary key,
  user_id uuid not null references public.insparx_users(id) on delete cascade,
  type text not null check (type in ('PREMIUM_DEBIT', 'PAYOUT_CREDIT', 'REFUND', 'REFERRAL_BONUS')),
  amount numeric not null,
  balance_after numeric not null,
  description text not null,
  reference_id text,
  created_at timestamptz not null default now()
);

create index if not exists insparx_wallet_entries_user_created_idx
  on public.insparx_wallet_entries (user_id, created_at desc);

create table if not exists public.insparx_push_subscriptions (
  id uuid primary key,
  user_id uuid not null references public.insparx_users(id) on delete cascade,
  endpoint text not null,
  keys jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.insparx_forecast_alert_logs (
  id uuid primary key,
  user_id uuid not null references public.insparx_users(id) on delete cascade,
  trigger_id text not null,
  ist_date text not null,
  probability numeric not null,
  created_at timestamptz not null default now()
);

create table if not exists public.insparx_trigger_rule_versions (
  id uuid primary key,
  version integer not null,
  rules jsonb not null,
  active_from timestamptz not null,
  created_by text not null,
  created_by_email text,
  reason text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.insparx_trigger_fire_logs (
  id uuid primary key,
  trigger_id text not null,
  trigger_name text not null,
  city text not null,
  metric text not null,
  observed_value numeric not null,
  threshold numeric not null,
  unit text not null,
  data_source text not null,
  fired_at timestamptz not null,
  workers_paid integer not null default 0,
  rule_version integer not null default 1
);

create table if not exists public.insparx_partner_batches (
  id uuid primary key,
  partner_user_id uuid not null references public.insparx_users(id) on delete cascade,
  total_riders integer not null,
  total_premium_paid numeric not null,
  rider_user_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.insparx_assistant_tool_logs (
  id uuid primary key,
  user_id uuid not null references public.insparx_users(id) on delete cascade,
  tool_name text not null,
  args jsonb,
  result_summary text not null,
  created_at timestamptz not null default now()
);

alter table public.insparx_shifts enable row level security;
alter table public.insparx_wallet_entries enable row level security;
alter table public.insparx_push_subscriptions enable row level security;
alter table public.insparx_forecast_alert_logs enable row level security;
alter table public.insparx_trigger_rule_versions enable row level security;
alter table public.insparx_trigger_fire_logs enable row level security;
alter table public.insparx_partner_batches enable row level security;
alter table public.insparx_assistant_tool_logs enable row level security;

grant usage on schema public to service_role;
grant all on table
  public.insparx_shifts,
  public.insparx_wallet_entries,
  public.insparx_push_subscriptions,
  public.insparx_forecast_alert_logs,
  public.insparx_trigger_rule_versions,
  public.insparx_trigger_fire_logs,
  public.insparx_partner_batches,
  public.insparx_assistant_tool_logs
  to service_role;
