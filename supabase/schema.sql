-- MicroClinic — schéma Supabase (à exécuter une fois : SQL Editor → New query → Run)
-- Sécurité : RLS activée partout ; un utilisateur ne voit que SES lignes.
-- Les abonnements ne sont modifiables que par vous (tableau de bord Supabase / clé secrète), jamais par le site.

-- 1) Profils -------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "profil: lecture propre" on public.profiles;
create policy "profil: lecture propre" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "profil: modification propre" on public.profiles;
create policy "profil: modification propre" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2) Progression synchronisée (progression, favoris, notes, historique) --
create table if not exists public.user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  progress jsonb not null default '{}'::jsonb,
  fav jsonb not null default '{}'::jsonb,
  notes jsonb not null default '{}'::jsonb,
  history jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;
drop policy if exists "data: lecture propre" on public.user_data;
create policy "data: lecture propre" on public.user_data for select to authenticated using (auth.uid() = user_id);
drop policy if exists "data: ajout propre" on public.user_data;
create policy "data: ajout propre" on public.user_data for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "data: modification propre" on public.user_data;
create policy "data: modification propre" on public.user_data for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3) Abonnements (lecture seule côté site) -------------------------------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('fiches','cas','pack','pass_dems')),
  status text not null default 'active' check (status in ('active','expired','cancelled')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists subscriptions_user_idx on public.subscriptions(user_id);
alter table public.subscriptions enable row level security;
drop policy if exists "abo: lecture propre" on public.subscriptions;
create policy "abo: lecture propre" on public.subscriptions for select to authenticated using (auth.uid() = user_id);

-- 4) Demandes de paiement BaridiMob / CCP (phase 4) ----------------------
create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('fiches','cas','pack','pass_dems')),
  period text not null check (period in ('monthly','yearly','pass')),
  amount_da integer not null check (amount_da > 0),
  reference text not null,
  receipt_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
alter table public.payment_requests enable row level security;
drop policy if exists "paiement: lecture propre" on public.payment_requests;
create policy "paiement: lecture propre" on public.payment_requests for select to authenticated using (auth.uid() = user_id);
drop policy if exists "paiement: ajout propre" on public.payment_requests;
create policy "paiement: ajout propre" on public.payment_requests for insert to authenticated
  with check (auth.uid() = user_id and status = 'pending');

-- 5) Droits explicites (l'accès automatique aux nouvelles tables est désactivé)
revoke all on public.profiles, public.user_data, public.subscriptions, public.payment_requests from anon;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.user_data to authenticated;
grant select on public.subscriptions to authenticated;
grant select, insert on public.payment_requests to authenticated;
