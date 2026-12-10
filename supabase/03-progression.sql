-- MicroClinic — 03 : synchronisation de l'objectif du jour et des auto-évaluations
-- À exécuter une fois dans Supabase > SQL Editor (sans danger si relancé).
alter table public.user_data add column if not exists extra jsonb not null default '{}'::jsonb;
