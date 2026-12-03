begin;

create table public.paystack_settlements (
  id bigint primary key check (id > 0),
  status text not null check (status in ('pending','success','failed')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  total_amount bigint not null check (total_amount >= 0),
  effective_amount bigint not null check (effective_amount >= 0),
  total_fees bigint not null check (total_fees >= 0),
  total_processed bigint not null check (total_processed >= 0),
  settlement_date timestamptz not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index paystack_settlements_date on public.paystack_settlements(settlement_date desc);

create table public.settlement_monitor (
  id text primary key check (id = 'prod'),
  initialized boolean not null default false,
  lease_token uuid,
  lease_until timestamptz,
  next_check_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  checked_count integer not null default 0
);
insert into public.settlement_monitor(id) values ('prod');

alter table public.paystack_settlements enable row level security;
alter table public.settlement_monitor enable row level security;
revoke all on public.paystack_settlements, public.settlement_monitor from anon, authenticated;
grant select on public.paystack_settlements, public.settlement_monitor to authenticated;
grant all on public.paystack_settlements, public.settlement_monitor to service_role;
create policy owner_settlements on public.paystack_settlements for select to authenticated using ((select public.is_owner()));
create policy owner_settlement_monitor on public.settlement_monitor for select to authenticated using ((select public.is_owner()));

create function public.claim_settlement_scan(p_lease uuid) returns boolean
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_lease is null then raise exception 'Lease is required'; end if;
  update public.settlement_monitor set lease_token=p_lease, lease_until=now()+interval '2 minutes', last_attempt_at=now()
  where id='prod' and next_check_at<=now() and (lease_until is null or lease_until<now());
  return found;
end $$;

-- Payout changes and their durable notifications commit together. A failed scan
-- never marks a partial page set as successful or replaces the previous snapshot.
create function public.commit_settlement_scan(p_lease uuid, p_records jsonb, p_notifications jsonb) returns integer
language plpgsql set search_path = public, pg_temp as $$
declare monitor public.settlement_monitor; row jsonb; notice jsonb; recipient jsonb; previous_status text; queued integer:=0;
begin
  select * into monitor from public.settlement_monitor where id='prod' for update;
  if monitor.lease_token is distinct from p_lease or p_lease is null or monitor.lease_until<now() then
    raise exception 'Settlement scan lease expired';
  end if;
  if jsonb_typeof(p_records) is distinct from 'array' or jsonb_typeof(p_notifications) is distinct from 'array' then
    raise exception 'Invalid settlement scan';
  end if;
  for row in select value from jsonb_array_elements(p_records) loop
    select status into previous_status from public.paystack_settlements where id=(row->>'id')::bigint;
    insert into public.paystack_settlements(id,status,currency,total_amount,effective_amount,total_fees,total_processed,settlement_date)
    values ((row->>'id')::bigint,row->>'status',row->>'currency',(row->>'total_amount')::bigint,(row->>'effective_amount')::bigint,
      (row->>'total_fees')::bigint,(row->>'total_processed')::bigint,(row->>'settlement_date')::timestamptz)
    on conflict(id) do update set status=excluded.status,currency=excluded.currency,total_amount=excluded.total_amount,
      effective_amount=excluded.effective_amount,total_fees=excluded.total_fees,total_processed=excluded.total_processed,
      settlement_date=excluded.settlement_date,last_seen_at=now();
    if monitor.initialized and row->>'status' in ('success','failed') and previous_status is distinct from row->>'status' then
      select value into notice from jsonb_array_elements(p_notifications)
      where value->>'id'=row->>'id' and value->>'status'=row->>'status';
      if notice is null or jsonb_typeof(notice->'recipients') is distinct from 'array' or jsonb_array_length(notice->'recipients')=0 then
        raise exception 'Settlement notification is required';
      end if;
      for recipient in select value from jsonb_array_elements(notice->'recipients') loop
        -- Auth email verification uses the server Auth Admin API before queuing
        -- and again before delivery; service_role has no direct auth.users grant.
        if not exists (select 1 from public.staff_access s join public.profiles p on p.id=s.user_id
          where s.user_id=(recipient->>'owner_id')::uuid and s.is_owner and s.is_active and p.role='admin') then
          raise exception 'An active owner is required';
        end if;
        if jsonb_typeof(recipient->'sealed') is distinct from 'object' then raise exception 'Encrypted notification is required'; end if;
        perform public.enqueue_workflow_job('email',jsonb_build_object('sealed',recipient->'sealed'),
          'settlement:prod:'||(row->>'id')||':'||(row->>'status')||':'||(recipient->>'owner_id'));
        queued:=queued+1;
      end loop;
    end if;
  end loop;
  update public.settlement_monitor set initialized=true,lease_token=null,lease_until=null,next_check_at=now()+interval '10 minutes',
    last_success_at=now(),last_error=null,checked_count=jsonb_array_length(p_records) where id='prod';
  return queued;
end $$;

create function public.fail_settlement_scan(p_lease uuid) returns void
language sql set search_path = public, pg_temp as $$
  update public.settlement_monitor set lease_token=null,lease_until=null,next_check_at=now()+interval '1 minute',
    last_error='The payout check failed. The previous successful scan is retained; check Paystack and monitor configuration.'
  where id='prod' and lease_token=p_lease;
$$;

revoke all on function public.claim_settlement_scan(uuid), public.commit_settlement_scan(uuid,jsonb,jsonb), public.fail_settlement_scan(uuid) from public, anon, authenticated;
grant execute on function public.claim_settlement_scan(uuid), public.commit_settlement_scan(uuid,jsonb,jsonb), public.fail_settlement_scan(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
