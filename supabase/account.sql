-- Executar em projeto dedicado do Supabase com o Auth habilitado.
create table public.workspace (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  version integer not null default 1 check (version > 0),
  theme text not null default 'auto' check (theme in ('auto', 'light', 'dark')),
  csv_profile text not null default 'excel' check (csv_profile in ('excel', 'analysis')),
  favorites integer[] not null default '{}' check (cardinality(favorites) <= 100),
  analyses jsonb not null default '[]' check (
    jsonb_typeof(analyses) = 'array' and jsonb_array_length(analyses) <= 50
    and octet_length(analyses::text) <= 131072
  )
);
alter table public.workspace enable row level security;
revoke all on table public.workspace from public, anon, authenticated;
grant select, insert, update, delete on table public.workspace to authenticated;
create policy own_workspace on public.workspace for all to authenticated
  using ((select auth.uid()) = owner)
  with check ((select auth.uid()) = owner);

-- Somente o servidor pode associar uma chave de recuperação à conta.
create table public.account_recovery (
  user_id uuid primary key references auth.users(id) on delete cascade,
  digest text not null unique check (digest ~ '^[0-9a-f]{64}$')
);
create table public.account_budget (
  action text primary key check (action in ('create', 'recover')),
  started_at timestamptz not null,
  attempts integer not null
);
alter table public.account_recovery enable row level security;
alter table public.account_budget enable row level security;
revoke all on table public.account_recovery, public.account_budget from public, anon, authenticated;
grant select, insert, update, delete on public.account_recovery, public.account_budget to service_role;

-- Teto por janela, sem armazenar endereços IP, nomes ou solicitações.
create function public.take_account_slot(operation text)
returns boolean language sql volatile security invoker set search_path = '' as $$
  insert into public.account_budget as b (action, started_at, attempts)
  values (operation, date_trunc('hour', now()), 1)
  on conflict (action) do update
  set started_at = excluded.started_at,
      attempts = case when excluded.started_at > b.started_at then 1 else b.attempts + 1 end
  returning attempts <= case when operation = 'create' then 40 else 80 end;
$$;
revoke execute on function public.take_account_slot(text) from public, anon, authenticated;
grant execute on function public.take_account_slot(text) to service_role;
