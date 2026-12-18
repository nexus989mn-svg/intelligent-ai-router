-- Perfil de cada usuário. Toda tabela nova segue o mesmo padrão: RLS ligado e política por dono.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  role text not null default 'usuario' check (role in ('usuario', 'admin')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "dono lê o próprio perfil" on public.profiles for select using (auth.uid() = id);
create policy "dono edita o próprio perfil" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id and role = (select role from public.profiles where id = auth.uid()));

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name) values (new.id, new.raw_user_meta_data ->> 'name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
