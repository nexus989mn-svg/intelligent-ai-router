-- V22: chaves da API por sistema. Cole no Lovable (SQL) e rode uma vez.
create table if not exists public.nexus_api_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  prefix text not null,
  key_hash text not null unique,
  signing_secret text not null,
  scopes text[] not null default '{}',
  rate_per_min integer not null default 60 check (rate_per_min between 1 and 2000),
  owner_id uuid not null,
  uses bigint not null default 0,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.nexus_api_keys enable row level security;
-- sem políticas: só o servidor da Nexus (service role) lê e grava

create table if not exists public.nexus_api_hits (
  key_id uuid not null references public.nexus_api_keys (id) on delete cascade,
  minute timestamptz not null,
  hits integer not null default 0,
  primary key (key_id, minute)
);
alter table public.nexus_api_hits enable row level security;

-- conta o uso do minuto de forma atômica e devolve o total (para o limite por minuto)
create or replace function public.nexus_api_hit(_key uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into nexus_api_hits (key_id, minute, hits) values (_key, date_trunc('minute', now()), 1)
  on conflict (key_id, minute) do update set hits = nexus_api_hits.hits + 1
  returning hits into n;
  update nexus_api_keys set uses = uses + 1, last_used_at = now() where id = _key;
  delete from nexus_api_hits where minute < now() - interval '1 day';
  return n;
end $$;
revoke all on function public.nexus_api_hit(uuid) from public, anon, authenticated;
