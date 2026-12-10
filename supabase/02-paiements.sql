-- MicroClinic — Phase 4 : paiements BaridiMob / CCP (à exécuter UNE fois, après schema.sql)
-- SQL Editor → New query → coller → Run

-- 1) Administrateurs --------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;   -- aucune policy : illisible via l'API
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- 2) Grille tarifaire (source de vérité pour les montants) -----------------
create table if not exists public.prices (
  plan text not null,
  period text not null,
  amount_da integer not null check (amount_da > 0),
  days integer not null check (days > 0),
  primary key (plan, period)
);
alter table public.prices enable row level security;
drop policy if exists "prix: lecture publique" on public.prices;
create policy "prix: lecture publique" on public.prices for select to anon, authenticated using (true);
revoke all on public.prices from anon, authenticated;
grant select on public.prices to anon, authenticated;

insert into public.prices (plan, period, amount_da, days) values
  ('fiches', 'monthly', 800, 30),   ('fiches', 'yearly', 6500, 365),
  ('cas', 'monthly', 1200, 30),     ('cas', 'yearly', 9500, 365),
  ('pack', 'monthly', 1500, 30),    ('pack', 'yearly', 12000, 365),
  ('pass_dems', 'pass', 7000, 183)
on conflict (plan, period) do update set amount_da = excluded.amount_da, days = excluded.days;

-- 3) Demandes de paiement : colonnes de suivi + règles serveur -------------
alter table public.payment_requests add column if not exists reviewed_at timestamptz;
alter table public.payment_requests add column if not exists admin_note text;

-- Le montant, la référence et le statut sont fixés par le serveur, jamais par le navigateur.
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
  return new;
end $$;
drop trigger if exists payment_request_defaults on public.payment_requests;
create trigger payment_request_defaults before insert on public.payment_requests
  for each row execute function public.payment_request_defaults();

-- L'étudiant peut seulement joindre son reçu (tant que la demande est en attente) ou annuler.
revoke update, delete on public.payment_requests from authenticated;
grant update (receipt_path) on public.payment_requests to authenticated;
grant delete on public.payment_requests to authenticated;
drop policy if exists "paiement: reçu propre" on public.payment_requests;
create policy "paiement: reçu propre" on public.payment_requests for update to authenticated
  using (auth.uid() = user_id and status = 'pending')
  with check (auth.uid() = user_id and status = 'pending' and receipt_path like auth.uid()::text || '/%');
drop policy if exists "paiement: annulation propre" on public.payment_requests;
create policy "paiement: annulation propre" on public.payment_requests for delete to authenticated
  using (auth.uid() = user_id and status = 'pending');

-- Lecture admin
drop policy if exists "paiement: lecture admin" on public.payment_requests;
create policy "paiement: lecture admin" on public.payment_requests for select to authenticated using (public.is_admin());
drop policy if exists "profil: lecture admin" on public.profiles;
create policy "profil: lecture admin" on public.profiles for select to authenticated using (public.is_admin());
drop policy if exists "abo: lecture admin" on public.subscriptions;
create policy "abo: lecture admin" on public.subscriptions for select to authenticated using (public.is_admin());

-- 4) Validation / refus (admin uniquement) ---------------------------------
create or replace function public.approve_payment(req uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.payment_requests; d integer; base timestamptz;
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  select * into r from public.payment_requests where id = req for update;
  if not found or r.status <> 'pending' then raise exception 'Demande introuvable ou déjà traitée'; end if;
  select days into d from public.prices where plan = r.plan and period = r.period;
  -- prolonge un abonnement actif de la même formule au lieu de perdre des jours
  select max(ends_at) into base from public.subscriptions
    where user_id = r.user_id and plan = r.plan and status = 'active' and ends_at > now();
  insert into public.subscriptions (user_id, plan, starts_at, ends_at)
    values (r.user_id, r.plan, now(), coalesce(base, now()) + make_interval(days => d));
  update public.payment_requests set status = 'approved', reviewed_at = now() where id = req;
end $$;

create or replace function public.reject_payment(req uuid, note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  update public.payment_requests set status = 'rejected', reviewed_at = now(), admin_note = left(note, 500)
    where id = req and status = 'pending';
  if not found then raise exception 'Demande introuvable ou déjà traitée'; end if;
end $$;
revoke all on function public.approve_payment(uuid) from public;
revoke all on function public.reject_payment(uuid, text) from public;
grant execute on function public.approve_payment(uuid) to authenticated;
grant execute on function public.reject_payment(uuid, text) to authenticated;

-- 5) Stockage privé des reçus (5 Mo max, images ou PDF) --------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "reçu: dépôt propre" on storage.objects;
create policy "reçu: dépôt propre" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "reçu: lecture propre ou admin" on storage.objects;
create policy "reçu: lecture propre ou admin" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
