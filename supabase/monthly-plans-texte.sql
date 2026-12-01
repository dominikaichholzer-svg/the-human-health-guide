-- Monatsplanung: was die Leaderin persönlich und mit ihrem Team macht (Dez 2026).
-- Im Supabase SQL Editor einmal ausführen.
alter table monthly_plans add column if not exists persoenlich_text text;
alter table monthly_plans add column if not exists team_text text;
