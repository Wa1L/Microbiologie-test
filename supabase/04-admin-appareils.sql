-- MicroClinic — 04 : outils d'administration, limite d'appareils, e-mail sur les demandes
-- SQL Editor → New query → coller → Run (sans danger si relancé).

-- 1) E-mail du compte recopié sur chaque demande (pour les notifications) ------
alter table public.payment_requests add column if not exists email text;
update public.payment_requests p set email = u.email from auth.users u where u.id = p.user_id and p.email is null;

create or replace function public.payment_request_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
declare price integer; pending integer;
begin
  select amount_da into price from public.prices where plan = new.plan and period = new.period;
  if price is null then raise exception 'Formule invalide'; end if;
  select count(*) into pending from public.payment_requests where user_id = new.user_id and status = 'pending';
  if pending >= 3 then raise exception 'Vous avez déjà 3 demandes en attente'; end if;
  new.amount_da := price;
  new.reference := 'MC-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
  new.status := 'pending';
  new.receipt_path := null;
  new.reviewed_at := null;
  new.admin_note := null;
  new.created_at := now();
  new.email := (select email from auth.users where id = new.user_id);
  return new;
end $$;

-- 2) Journal des accès accordés à la main ------------------------------------
create table if not exists public.admin_grants (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null,
  days integer not null,
  note text,
  created_at timestamptz not null default now()
);
alter table public.admin_grants enable row level security;   -- lecture via les fonctions admin uniquement
revoke all on public.admin_grants from anon, authenticated;

-- 3) Statistiques -------------------------------------------------------------
create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = public as $$
declare out json;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  select json_build_object(
    'users', (select count(*) from auth.users),
    'users_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'subscribers', (select count(distinct user_id) from public.subscriptions where status = 'active' and ends_at > now()),
    'by_plan', (select coalesce(json_object_agg(plan, n), '{}'::json) from (
        select plan, count(distinct user_id) n from public.subscriptions where status = 'active' and ends_at > now() group by plan) t),
    'pending', (select count(*) from public.payment_requests where status = 'pending'),
    'pending_with_receipt', (select count(*) from public.payment_requests where status = 'pending' and receipt_path is not null),
    'revenue_month', (select coalesce(sum(amount_da), 0) from public.payment_requests
        where status = 'approved' and reviewed_at >= date_trunc('month', now())),
    'revenue_total', (select coalesce(sum(amount_da), 0) from public.payment_requests where status = 'approved'),
    'revenue_by_month', (select coalesce(json_agg(json_build_object('m', to_char(m, 'YYYY-MM'), 'da', da) order by m), '[]'::json) from (
        select gs as m, coalesce((select sum(amount_da) from public.payment_requests
          where status = 'approved' and date_trunc('month', reviewed_at) = gs), 0) as da
        from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') gs) t),
    'expiring', (select coalesce(json_agg(x order by x.ends_at), '[]'::json) from (
        select s.user_id, u.email, s.plan, s.ends_at from public.subscriptions s join auth.users u on u.id = s.user_id
        where s.status = 'active' and s.ends_at > now() and s.ends_at < now() + interval '10 days'
          and not exists (select 1 from public.subscriptions s2 where s2.user_id = s.user_id and s2.plan = s.plan
                          and s2.status = 'active' and s2.ends_at > s.ends_at)) x)
  ) into out;
  return out;
end $$;

-- 4) Recherche d'un compte, détail, octroi / retrait d'accès -----------------
create or replace function public.admin_find_users(q text) returns table (id uuid, email text, created_at timestamptz, active_plans text[], devices integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  return query
    select u.id, u.email::text, u.created_at,
      array(select distinct s.plan from public.subscriptions s where s.user_id = u.id and s.status = 'active' and s.ends_at > now()),
      (select count(*)::int from public.user_devices d where d.user_id = u.id)
    from auth.users u
    where q is null or q = '' or u.email ilike '%' || q || '%'
    order by u.created_at desc limit 25;
end $$;

create or replace function public.admin_user_subscriptions(uid uuid) returns setof public.subscriptions
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  return query select * from public.subscriptions where user_id = uid order by ends_at desc limit 50;
end $$;

create or replace function public.admin_grant(uid uuid, p_plan text, p_days integer, p_note text default null) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare base timestamptz; fin timestamptz;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  if p_plan not in ('fiches','cas','pack','pass_dems') then raise exception 'Formule invalide'; end if;
  if p_days is null or p_days < 1 or p_days > 1100 then raise exception 'Durée invalide (1 à 1100 jours)'; end if;
  if not exists (select 1 from auth.users where id = uid) then raise exception 'Compte introuvable'; end if;
  select max(ends_at) into base from public.subscriptions
    where user_id = uid and plan = p_plan and status = 'active' and ends_at > now();
  fin := coalesce(base, now()) + make_interval(days => p_days);
  insert into public.subscriptions (user_id, plan, starts_at, ends_at) values (uid, p_plan, now(), fin);
  insert into public.admin_grants (admin_id, user_id, plan, days, note) values (auth.uid(), uid, p_plan, p_days, left(p_note, 300));
  return fin;
end $$;

create or replace function public.admin_revoke(sub uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  update public.subscriptions set status = 'cancelled' where id = sub;
end $$;

-- 5) Appareils : 2 par compte -------------------------------------------------
create table if not exists public.user_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  label text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (user_id, device_id)
);
alter table public.user_devices enable row level security;
drop policy if exists "appareils: lecture propre" on public.user_devices;
create policy "appareils: lecture propre" on public.user_devices for select to authenticated using (auth.uid() = user_id);
revoke all on public.user_devices from anon, authenticated;
grant select on public.user_devices to authenticated;

create table if not exists public.device_removals (
  user_id uuid not null references auth.users(id) on delete cascade,
  removed_at timestamptz not null default now()
);
alter table public.device_removals enable row level security;
revoke all on public.device_removals from anon, authenticated;

-- Appelée par le Worker à chaque ouverture de contenu payant. Renvoie 'ok' ou 'limit'.
create or replace function public.touch_device(p_device text, p_label text default null) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n integer; max_devices constant integer := 2;
begin
  if uid is null then raise exception 'Non connecté'; end if;
  if p_device !~ '^[0-9a-f-]{36}$' then return 'limit'; end if;
  update public.user_devices set last_seen = now(), label = coalesce(left(p_label, 80), label)
    where user_id = uid and device_id = p_device;
  if found then return 'ok'; end if;
  -- un appareil inutilisé depuis 30 jours libère sa place
  delete from public.user_devices where user_id = uid and last_seen < now() - interval '30 days';
  select count(*) into n from public.user_devices where user_id = uid;
  if n >= max_devices and not public.is_admin() then return 'limit'; end if;
  insert into public.user_devices (user_id, device_id, label) values (uid, p_device, left(p_label, 80))
    on conflict do nothing;
  return 'ok';
end $$;

-- L'abonné peut retirer un appareil, au plus une fois par semaine (évite le partage tournant).
create or replace function public.remove_device(p_device text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); last timestamptz;
begin
  if uid is null then raise exception 'Non connecté'; end if;
  select max(removed_at) into last from public.device_removals where user_id = uid;
  if last is not null and last > now() - interval '7 days' then
    raise exception 'Vous pourrez retirer un autre appareil à partir du %', to_char(last + interval '7 days', 'DD/MM/YYYY');
  end if;
  delete from public.user_devices where user_id = uid and device_id = p_device;
  if found then insert into public.device_removals (user_id) values (uid); end if;
end $$;

create or replace function public.admin_reset_devices(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  delete from public.user_devices where user_id = uid;
  delete from public.device_removals where user_id = uid;
end $$;

-- 6) Droits d'exécution -------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'admin_stats()', 'admin_find_users(text)', 'admin_user_subscriptions(uuid)',
    'admin_grant(uuid, text, integer, text)', 'admin_revoke(uuid)',
    'touch_device(text, text)', 'remove_device(text)', 'admin_reset_devices(uuid)'
  ] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
