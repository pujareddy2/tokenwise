create table if not exists public.tokenwise_leads (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.tokenwise_reports(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254),
  company_name text check (company_name is null or char_length(company_name) between 1 and 120),
  job_role text check (job_role is null or char_length(job_role) between 1 and 100),
  monthly_spend_band text check (monthly_spend_band is null or monthly_spend_band in ('under_1k', '1k_10k', '10k_50k', 'over_50k')),
  created_at timestamptz not null default now()
);

create unique index if not exists tokenwise_leads_report_email_unique
  on public.tokenwise_leads (report_id, lower(email));

create table if not exists public.tokenwise_lead_rate_limits (
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count between 0 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (ip_hash, window_start)
);

alter table public.tokenwise_leads enable row level security;
alter table public.tokenwise_lead_rate_limits enable row level security;

create or replace function public.tokenwise_consume_lead_rate_limit(p_ip_hash text)
returns table (allowed boolean, reason text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window_start timestamptz := to_timestamp(floor(extract(epoch from now()) / 900) * 900);
  v_request_count integer;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    return query select false, 'invalid_ip_hash';
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tokenwise-lead:' || p_ip_hash, 0));
  select request_count into v_request_count
    from public.tokenwise_lead_rate_limits
    where ip_hash = p_ip_hash and window_start = v_window_start
    for update;
  if coalesce(v_request_count, 0) >= 5 then
    return query select false, 'rate_limited';
    return;
  end if;

  insert into public.tokenwise_lead_rate_limits (ip_hash, window_start, request_count)
    values (p_ip_hash, v_window_start, 1)
    on conflict (ip_hash, window_start)
    do update set request_count = public.tokenwise_lead_rate_limits.request_count + 1, updated_at = now();
  return query select true, 'allowed';
end;
$$;

revoke all on table public.tokenwise_leads from public, anon, authenticated;
revoke all on table public.tokenwise_lead_rate_limits from public, anon, authenticated;
revoke all on function public.tokenwise_consume_lead_rate_limit(text) from public, anon, authenticated;
grant insert, select on table public.tokenwise_leads to service_role;
grant execute on function public.tokenwise_consume_lead_rate_limit(text) to service_role;

comment on table public.tokenwise_leads is
  'Private lead submissions associated with TokenWise reports; no public or authenticated access policy is defined.';
comment on table public.tokenwise_lead_rate_limits is
  'Short-window rate-limit counters keyed only by HMACed client IP; raw IP addresses are never stored.';
