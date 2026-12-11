-- InsparX Supabase Postgres Schema
-- Run this in the Supabase SQL Editor (or via Supabase MCP execute_sql once connected)

create table if not exists public.insparx_users (
  id uuid primary key,
  phone text,
  email text,
  password_hash text,
  role text not null default 'worker' check (role in ('worker', 'admin', 'partner')),
  auth_provider text not null default 'otp' check (auth_provider in ('otp', 'email', 'supabase')),
  name text not null default '',
  dob text not null default '',
  gender text not null default '',
  city text not null default '',
  platform text not null default '',
  work_type text not null default '',
  working_hours integer not null default 8,
  daily_earnings numeric(10, 2) not null default 800,
  location_permission boolean not null default false,
  notification_opt_in boolean not null default false,
  onboarded boolean not null default false,
  behavioral jsonb not null default '{"avgDailyTrips":18,"nightShiftRatio":20,"safetyDrivingScore":86,"harshBrakingEvents":2,"zoneRiskLevel":"Moderate","weatherExposureHours":6}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.insparx_users
  alter column phone drop not null;

alter table public.insparx_users
  add column if not exists email text,
  add column if not exists password_hash text,
  add column if not exists role text not null default 'worker',
  add column if not exists auth_provider text not null default 'otp';

alter table public.insparx_users drop constraint if exists insparx_users_role_check;
alter table public.insparx_users
  add constraint insparx_users_role_check check (role in ('worker', 'admin', 'partner'));

alter table public.insparx_users drop constraint if exists insparx_users_auth_provider_check;
alter table public.insparx_users
  add constraint insparx_users_auth_provider_check check (auth_provider in ('otp', 'email', 'supabase'));

create unique index if not exists insparx_users_phone_unique_idx
  on public.insparx_users (phone)
  where phone is not null and phone <> '';

create unique index if not exists insparx_users_email_unique_idx
  on public.insparx_users (email)
  where email is not null and email <> '';

create table if not exists public.insparx_policies (
  id uuid primary key,
  user_id uuid not null unique references public.insparx_users(id) on delete cascade,
  policy_number text not null unique,
  tier text not null default 'Shield Plus' check (tier in ('Essential', 'Shield Plus', 'Sanctuary Pro')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'PAUSED', 'REVIEW')),
  base_premium numeric(10, 2) not null,
  dynamic_premium numeric(10, 2) not null,
  coverage_limit numeric(12, 2) not null,
  addons jsonb not null default '[]'::jsonb,
  risk_score integer not null,
  risk_tier text not null check (risk_tier in ('Low', 'Moderate', 'Elevated', 'High')),
  safety_index integer not null,
  premium_reasoning text not null,
  ai_analysis jsonb,
  premium_history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists insparx_policies_user_id_idx on public.insparx_policies (user_id);

create table if not exists public.insparx_claims (
  id uuid primary key,
  user_id uuid not null references public.insparx_users(id) on delete cascade,
  claim_number text not null unique,
  icon text not null,
  title text not null,
  category text not null check (category in ('WEATHER', 'TRAFFIC', 'HEALTH', 'ACCIDENT')),
  trigger_source text not null check (trigger_source in ('ZERO_TOUCH', 'MANUAL')),
  status text not null check (status in ('PENDING', 'PROCESSING', 'APPROVED', 'PAID', 'REJECTED')),
  detail text not null,
  amount_value numeric(10, 2) not null,
  amount text not null,
  disruption_hours numeric(5, 2) not null default 2,
  telemetry_confidence numeric(5, 2) not null default 95,
  color text not null check (color in ('green', 'blue', 'amber', 'red')),
  payout_reference text,
  payout_method text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists insparx_claims_user_id_created_at_idx
  on public.insparx_claims (user_id, created_at desc);

-- Enable Row Level Security on all exposed public tables.
alter table public.insparx_users enable row level security;
alter table public.insparx_policies enable row level security;
alter table public.insparx_claims enable row level security;

-- Ensure backend service_role has full access to tables while keeping anon/public locked down by RLS.
grant usage on schema public to service_role;
grant all on table public.insparx_users, public.insparx_policies, public.insparx_claims to service_role;
