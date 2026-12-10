-- MicroClinic — 05 : panneau d'administration (journal, statistiques, comptes, contenu)
-- Prérequis : 02, 03 et 04 déjà exécutés.
-- SQL Editor → New query → coller → Run (sans danger si relancé).

-- 1) Journal des actions d'administration -------------------------------------
create table if not exists public.admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid,
  admin_email text,
  action text not null,           -- approve | reject | grant | revoke | reset_devices
  user_id uuid,
  request_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_log_created_idx on public.admin_log(created_at desc);
alter table public.admin_log enable row level security;
revoke all on public.admin_log from anon, authenticated;

create or replace function public.log_admin(p_action text, p_user uuid, p_req uuid, p_details jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.admin_log (admin_id, admin_email, action, user_id, request_id, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), p_action, p_user, p_req, coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function public.log_admin(text, uuid, uuid, jsonb) from public, anon, authenticated;

-- 2) Validation / refus / octroi / retrait / appareils : mêmes règles + journal ---
create or replace function public.approve_payment(req uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.payment_requests; d integer; base timestamptz; fin timestamptz;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  select * into r from public.payment_requests where id = req for update;
  if not found or r.status <> 'pending' then raise exception 'Demande introuvable ou déjà traitée'; end if;
  select days into d from public.prices where plan = r.plan and period = r.period;
  select max(ends_at) into base from public.subscriptions
    where user_id = r.user_id and plan = r.plan and status = 'active' and ends_at > now();
  fin := coalesce(base, now()) + make_interval(days => d);
  insert into public.subscriptions (user_id, plan, starts_at, ends_at) values (r.user_id, r.plan, now(), fin);
  update public.payment_requests set status = 'approved', reviewed_at = now() where id = req;
  perform public.log_admin('approve', r.user_id, req, json_build_object(
    'plan', r.plan, 'period', r.period, 'amount_da', r.amount_da, 'reference', r.reference, 'email', r.email, 'ends_at', fin)::jsonb);
end $$;

create or replace function public.reject_payment(req uuid, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.payment_requests;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  if coalesce(btrim(note), '') = '' then raise exception 'Indiquez le motif du refus (il est envoyé à l''étudiant)'; end if;
  update public.payment_requests set status = 'rejected', reviewed_at = now(), admin_note = left(note, 500)
    where id = req and status = 'pending' returning * into r;
  if not found then raise exception 'Demande introuvable ou déjà traitée'; end if;
  perform public.log_admin('reject', r.user_id, req, json_build_object(
    'plan', r.plan, 'period', r.period, 'amount_da', r.amount_da, 'reference', r.reference, 'email', r.email, 'note', left(note, 500))::jsonb);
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
  perform public.log_admin('grant', uid, null, json_build_object(
    'plan', p_plan, 'days', p_days, 'ends_at', fin, 'note', left(p_note, 300),
    'email', (select email from auth.users where id = uid))::jsonb);
  return fin;
end $$;

create or replace function public.admin_revoke(sub uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.subscriptions;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  update public.subscriptions set status = 'cancelled' where id = sub and status = 'active' returning * into s;
  if not found then raise exception 'Abonnement introuvable ou déjà retiré'; end if;
  perform public.log_admin('revoke', s.user_id, null, json_build_object(
    'plan', s.plan, 'ends_at', s.ends_at, 'email', (select email from auth.users where id = s.user_id))::jsonb);
end $$;

create or replace function public.admin_reset_devices(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  delete from public.user_devices where user_id = uid;
  get diagnostics n = row_count;
  delete from public.device_removals where user_id = uid;
  perform public.log_admin('reset_devices', uid, null, json_build_object(
    'removed', n, 'email', (select email from auth.users where id = uid))::jsonb);
end $$;

create or replace function public.admin_log_list(p_limit integer default 200) returns setof public.admin_log
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  return query select * from public.admin_log order by created_at desc limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end $$;

-- 3) Ouvertures de cas (une ligne par compte, cas et jour) ----------------------
create table if not exists public.case_views (
  user_id uuid not null references auth.users(id) on delete cascade,
  case_id text not null,
  day date not null default current_date,
  primary key (user_id, case_id, day)
);
create index if not exists case_views_case_idx on public.case_views(case_id);
alter table public.case_views enable row level security;
revoke all on public.case_views from anon, authenticated;

create or replace function public.log_case_view(p_case text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_case !~ '^cas-[A-Za-z0-9._-]{1,60}$' then return; end if;
  insert into public.case_views (user_id, case_id) values (auth.uid(), p_case) on conflict do nothing;
end $$;

-- 4) Tableau de bord ----------------------------------------------------------
create or replace function public.admin_dashboard() returns json
language plpgsql stable security definer set search_path = public as $$
declare out json; m0 timestamptz := date_trunc('month', now());
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  select json_build_object(
    'revenue_month', (select coalesce(sum(amount_da), 0) from public.payment_requests where status = 'approved' and reviewed_at >= m0),
    'revenue_prev', (select coalesce(sum(amount_da), 0) from public.payment_requests
        where status = 'approved' and reviewed_at >= m0 - interval '1 month' and reviewed_at < m0),
    'revenue_total', (select coalesce(sum(amount_da), 0) from public.payment_requests where status = 'approved'),
    'payments_month', (select count(*) from public.payment_requests where status = 'approved' and reviewed_at >= m0),
    'subscribers', (select count(distinct user_id) from public.subscriptions where status = 'active' and ends_at > now()),
    'by_plan', (select coalesce(json_object_agg(plan, n), '{}'::json) from (
        select plan, count(distinct user_id) n from public.subscriptions where status = 'active' and ends_at > now() group by plan) t),
    'users', (select count(*) from auth.users),
    'signups_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'signups_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'signups_month', (select count(*) from auth.users where created_at >= m0),
    'paid_ever', (select count(distinct user_id) from public.payment_requests where status = 'approved'),
    'paid_30d_cohort', (select count(distinct u.id) from auth.users u join public.payment_requests p on p.user_id = u.id and p.status = 'approved'
        where u.created_at > now() - interval '30 days'),
    'pending', (select count(*) from public.payment_requests where status = 'pending'),
    'pending_with_receipt', (select count(*) from public.payment_requests where status = 'pending' and receipt_path is not null),
    'revenue_by_month', (select coalesce(json_agg(json_build_object('m', to_char(m, 'YYYY-MM'), 'da', da) order by m), '[]'::json) from (
        select gs as m, coalesce((select sum(amount_da) from public.payment_requests
          where status = 'approved' and date_trunc('month', reviewed_at) = gs), 0) as da
        from generate_series(m0 - interval '11 months', m0, interval '1 month') gs) t),
    'signups_by_week', (select coalesce(json_agg(json_build_object('w', to_char(w, 'YYYY-MM-DD'), 'n', n) order by w), '[]'::json) from (
        select gs as w, (select count(*) from auth.users where date_trunc('week', created_at) = gs) as n
        from generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') gs) t),
    'expiring', (select coalesce(json_agg(x order by x.ends_at), '[]'::json) from (
        select s.user_id, u.email, p.full_name, s.plan, s.ends_at from public.subscriptions s
          join auth.users u on u.id = s.user_id left join public.profiles p on p.id = s.user_id
        where s.status = 'active' and s.ends_at > now() and s.ends_at < now() + interval '14 days'
          and not exists (select 1 from public.subscriptions s2 where s2.user_id = s.user_id and s2.plan = s.plan
                          and s2.status = 'active' and s2.ends_at > s.ends_at)) x)
  ) into out;
  return out;
end $$;

-- 5) Comptes : liste avec formule, fin, appareils, dernière activité -------------
create or replace function public.admin_users(q text default null, p_filter text default 'all', p_limit integer default 100)
returns table (id uuid, email text, full_name text, created_at timestamptz, last_sign_in timestamptz, last_activity timestamptz,
               plans text[], ends_at timestamptz, devices integer, paid_da bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  return query
  with base as (
    select u.id, u.email::text as email, pr.full_name, u.created_at, u.last_sign_in_at,
      greatest(u.last_sign_in_at, (select max(last_seen) from public.user_devices d where d.user_id = u.id),
               (select updated_at from public.user_data x where x.user_id = u.id)) as last_activity,
      array(select distinct s.plan from public.subscriptions s where s.user_id = u.id and s.status = 'active' and s.ends_at > now()) as plans,
      (select max(s.ends_at) from public.subscriptions s where s.user_id = u.id and s.status = 'active' and s.ends_at > now()) as ends_at,
      (select count(*)::int from public.user_devices d where d.user_id = u.id) as devices,
      (select coalesce(sum(amount_da), 0)::bigint from public.payment_requests p where p.user_id = u.id and p.status = 'approved') as paid_da
    from auth.users u left join public.profiles pr on pr.id = u.id
    where coalesce(q, '') = '' or u.email ilike '%' || q || '%' or pr.full_name ilike '%' || q || '%'
       or exists (select 1 from public.payment_requests p where p.user_id = u.id and p.reference ilike '%' || q || '%')
  )
  select b.* from base b
  where case coalesce(p_filter, 'all')
      when 'active' then cardinality(b.plans) > 0
      when 'free' then cardinality(b.plans) = 0
      when 'expiring' then b.ends_at < now() + interval '14 days'
      else true end
  order by b.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

create or replace function public.admin_user_devices(uid uuid) returns setof public.user_devices
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  return query select * from public.user_devices where user_id = uid order by last_seen desc;
end $$;

-- 6) Contenu : cas les plus ouverts, terminés, et notés « Raté » ----------------
create or replace function public.admin_content_stats(p_days integer default 30) returns json
language plpgsql stable security definer set search_path = public as $$
declare out json;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  select json_build_object(
    'opened', (select coalesce(json_agg(t), '[]'::json) from (
        select case_id as id, count(*) as views, count(distinct user_id) as users from public.case_views
        where day > current_date - coalesce(p_days, 30) group by case_id order by count(distinct user_id) desc, count(*) desc limit 25) t),
    'done', (select coalesce(json_agg(t), '[]'::json) from (
        select regexp_replace(k, '^.*/(cas-[^/]+)/?$', '\1') as id, count(*) as users
        from public.user_data, jsonb_object_keys(progress) k where k ~ '/cas-[^/]+/?$'
        group by 1 order by 2 desc limit 25) t),
    'ratings', (select coalesce(json_agg(t), '[]'::json) from (
        select regexp_replace(e.key, '^.*/(cas-[^/]+)/?$', '\1') as id,
          count(*) filter (where e.value #>> '{}' = 'ko') as ko,
          count(*) filter (where e.value #>> '{}' = 'mid') as mid,
          count(*) filter (where e.value #>> '{}' = 'ok') as ok
        from public.user_data, jsonb_each(coalesce(extra -> 'rating', '{}'::jsonb)) e
        where e.key ~ '/cas-[^/]+/?$'
        group by 1 having count(*) filter (where e.value #>> '{}' = 'ko') > 0
        order by 2 desc, (count(*) filter (where e.value #>> '{}' = 'ko'))::float / count(*) desc limit 25) t),
    'active_learners_7d', (select count(distinct user_id) from public.case_views where day > current_date - 7)
  ) into out;
  return out;
end $$;

-- 7) Droits d'exécution -------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'approve_payment(uuid)', 'reject_payment(uuid, text)', 'admin_grant(uuid, text, integer, text)', 'admin_revoke(uuid)',
    'admin_reset_devices(uuid)', 'admin_log_list(integer)', 'log_case_view(text)', 'admin_dashboard()',
    'admin_users(text, text, integer)', 'admin_user_devices(uuid)', 'admin_content_stats(integer)'
  ] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
