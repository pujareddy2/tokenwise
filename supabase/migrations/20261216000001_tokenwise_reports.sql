create table if not exists public.tokenwise_reports (
  id uuid primary key default gen_random_uuid(),
  workload_input jsonb not null check (jsonb_typeof(workload_input) = 'array'),
  cost_result jsonb not null check (jsonb_typeof(cost_result) = 'object'),
  created_at timestamptz not null default now()
);

alter table public.tokenwise_reports enable row level security;

revoke all on table public.tokenwise_reports from public, anon, authenticated;
grant insert, select on table public.tokenwise_reports to service_role;

comment on table public.tokenwise_reports is
  'Private server-calculated TokenWise report snapshots. No public or authenticated access policy is defined.';
