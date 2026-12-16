create extension if not exists pgcrypto;

create table if not exists public.tokenwise_intake_daily_spend (
  usage_day date primary key,
  reserved_usd numeric(12, 6) not null default 0 check (reserved_usd >= 0),
  actual_usd numeric(12, 6) not null default 0 check (actual_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tokenwise_intake_rate_limits (
  ip_hash text not null,
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (ip_hash, window_start)
);

create table if not exists public.tokenwise_intake_reservations (
  id uuid primary key default gen_random_uuid(),
  usage_day date not null,
  ip_hash text not null,
  estimated_usd numeric(12, 6) not null check (estimated_usd > 0 and estimated_usd <= 5),
  actual_usd numeric(12, 6),
  status text not null default 'reserved' check (status in ('reserved', 'reconciled')),
  created_at timestamptz not null default now(),
  reconciled_at timestamptz
);

create index if not exists tokenwise_intake_reservations_usage_day_idx
  on public.tokenwise_intake_reservations (usage_day);

alter table public.tokenwise_intake_daily_spend enable row level security;
alter table public.tokenwise_intake_rate_limits enable row level security;
alter table public.tokenwise_intake_reservations enable row level security;

create or replace function public.tokenwise_reserve_intake(
  p_ip_hash text,
  p_reservation_usd numeric
)
returns table (allowed boolean, reason text, reservation_id uuid, estimated_usd numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_window_start timestamptz := to_timestamp(floor(extract(epoch from now()) / 900) * 900);
  v_request_count integer;
  v_actual_usd numeric;
  v_reserved_usd numeric;
  v_reservation_id uuid;
begin
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    return query select false, 'invalid_ip_hash', null::uuid, null::numeric;
    return;
  end if;
  if p_reservation_usd is null or p_reservation_usd <= 0 or p_reservation_usd > 5 then
    return query select false, 'invalid_reservation', null::uuid, null::numeric;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));
  select request_count into v_request_count
    from public.tokenwise_intake_rate_limits
    where ip_hash = p_ip_hash and window_start = v_window_start
    for update;
  if coalesce(v_request_count, 0) >= 10 then
    return query select false, 'rate_limited', null::uuid, null::numeric;
    return;
  end if;

  insert into public.tokenwise_intake_daily_spend (usage_day)
    values (v_day)
    on conflict (usage_day) do nothing;
  select actual_usd, reserved_usd into v_actual_usd, v_reserved_usd
    from public.tokenwise_intake_daily_spend
    where usage_day = v_day
    for update;
  if v_actual_usd + v_reserved_usd + p_reservation_usd > 5 then
    return query select false, 'daily_cap_reached', null::uuid, null::numeric;
    return;
  end if;

  insert into public.tokenwise_intake_rate_limits (ip_hash, window_start, request_count)
    values (p_ip_hash, v_window_start, 1)
    on conflict (ip_hash, window_start)
    do update set request_count = public.tokenwise_intake_rate_limits.request_count + 1, updated_at = now();
  insert into public.tokenwise_intake_reservations (usage_day, ip_hash, estimated_usd)
    values (v_day, p_ip_hash, p_reservation_usd)
    returning id into v_reservation_id;
  update public.tokenwise_intake_daily_spend
    set reserved_usd = reserved_usd + p_reservation_usd, updated_at = now()
    where usage_day = v_day;
  return query select true, 'reserved', v_reservation_id, p_reservation_usd;
end;
$$;

create or replace function public.tokenwise_reconcile_intake(
  p_reservation_id uuid,
  p_actual_usd numeric
)
returns table (reconciled boolean, reason text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reservation public.tokenwise_intake_reservations%rowtype;
  v_reserved_usd numeric;
begin
  if p_actual_usd is null or p_actual_usd < 0 or p_actual_usd > 5 then
    return query select false, 'invalid_actual_cost';
    return;
  end if;
  select * into v_reservation
    from public.tokenwise_intake_reservations
    where id = p_reservation_id
    for update;
  if not found then
    return query select false, 'reservation_not_found';
    return;
  end if;
  if v_reservation.status <> 'reserved' then
    return query select false, 'reservation_already_reconciled';
    return;
  end if;
  select reserved_usd into v_reserved_usd
    from public.tokenwise_intake_daily_spend
    where usage_day = v_reservation.usage_day
    for update;
  if not found then
    return query select false, 'daily_spend_not_found';
    return;
  end if;
  if v_reserved_usd < v_reservation.estimated_usd then
    return query select false, 'reservation_ledger_mismatch';
    return;
  end if;
  if p_actual_usd > v_reservation.estimated_usd then
    return query select false, 'actual_cost_exceeds_reservation';
    return;
  end if;

  update public.tokenwise_intake_reservations
    set actual_usd = p_actual_usd, status = 'reconciled', reconciled_at = now()
    where id = p_reservation_id;
  update public.tokenwise_intake_daily_spend
    set reserved_usd = reserved_usd - v_reservation.estimated_usd,
        actual_usd = actual_usd + p_actual_usd,
        updated_at = now()
    where usage_day = v_reservation.usage_day;
  return query select true, 'reconciled';
end;
$$;

revoke all on table public.tokenwise_intake_daily_spend from public, anon, authenticated;
revoke all on table public.tokenwise_intake_rate_limits from public, anon, authenticated;
revoke all on table public.tokenwise_intake_reservations from public, anon, authenticated;
revoke all on function public.tokenwise_reserve_intake(text, numeric) from public, anon, authenticated;
revoke all on function public.tokenwise_reconcile_intake(uuid, numeric) from public, anon, authenticated;
grant execute on function public.tokenwise_reserve_intake(text, numeric) to service_role;
grant execute on function public.tokenwise_reconcile_intake(uuid, numeric) to service_role;
