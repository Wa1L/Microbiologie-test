-- MicroClinic — 06 : signalements d'anomalies (cas, fiches, articles)
-- Prérequis : 02 à 05 déjà exécutés.
-- SQL Editor → New query → coller → Run (sans danger si relancé).

create table if not exists public.reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('cas', 'fiche', 'article')),
  page text not null check (char_length(page) between 1 and 300),
  title text check (char_length(title) <= 300),
  category text not null check (category in ('corrige', 'enonce', 'contenu', 'affichage', 'autre')),
  message text not null check (char_length(btrim(message)) between 5 and 2000),
  status text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  admin_note text check (char_length(admin_note) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists reports_status_idx on public.reports(status, created_at desc);
create index if not exists reports_user_idx on public.reports(user_id, created_at desc);

alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant insert (kind, page, title, category, message) on public.reports to authenticated;

drop policy if exists "reports: insert own" on public.reports;
create policy "reports: insert own" on public.reports for insert to authenticated
  with check (user_id = auth.uid() and status = 'open');
drop policy if exists "reports: read own or admin" on public.reports;
create policy "reports: read own or admin" on public.reports for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Anti-abus : 15 signalements maximum par compte et par 24 h
create or replace function public.reports_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.reports where user_id = new.user_id and created_at > now() - interval '24 hours') >= 15 then
    raise exception 'Trop de signalements aujourd''hui. Réessayez demain.';
  end if;
  new.message := btrim(new.message);
  return new;
end $$;
drop trigger if exists reports_limit on public.reports;
create trigger reports_limit before insert on public.reports for each row execute function public.reports_limit();

-- Liste pour l'administration (avec l'e-mail de l'auteur)
create or replace function public.admin_reports(p_limit integer default 500)
returns table (id bigint, created_at timestamptz, email text, full_name text, kind text, page text, title text,
               category text, message text, status text, admin_note text, resolved_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  return query
    select r.id, r.created_at, u.email::text, coalesce(u.raw_user_meta_data->>'full_name', '')::text,
           r.kind, r.page, r.title, r.category, r.message, r.status, r.admin_note, r.resolved_at
    from public.reports r left join auth.users u on u.id = r.user_id
    order by (r.status = 'open') desc, r.created_at desc
    limit greatest(1, least(coalesce(p_limit, 500), 2000));
end $$;

-- Traiter un signalement (corrigé / sans suite / rouvrir), avec trace dans le journal
create or replace function public.admin_report_set(p_id bigint, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.reports;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  if p_status not in ('open', 'done', 'dismissed') then raise exception 'Statut invalide'; end if;
  update public.reports
     set status = p_status,
         admin_note = nullif(btrim(coalesce(p_note, admin_note, '')), ''),
         resolved_at = case when p_status = 'open' then null else now() end
   where id = p_id returning * into r;
  if not found then raise exception 'Signalement introuvable'; end if;
  perform public.log_admin('report', r.user_id, null,
    jsonb_build_object('report', r.id, 'status', p_status, 'page', r.page, 'title', r.title, 'note', r.admin_note,
                       'email', (select email from auth.users where id = r.user_id)));
end $$;

revoke all on function public.admin_reports(integer) from public, anon;
revoke all on function public.admin_report_set(bigint, text, text) from public, anon;
grant execute on function public.admin_reports(integer) to authenticated;
grant execute on function public.admin_report_set(bigint, text, text) to authenticated;
