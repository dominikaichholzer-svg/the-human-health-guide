-- Täglicher FLP360-Import (Dez 2026): Dominik lädt einmal am Tag seinen
-- Downline-Export hoch (Admin-Dashboard oder Telegram an JARVIS). Daraus werden
-- die Zahlen aller Leaderinnen und ihrer Teams automatisch gefüllt.
-- Nur Ergänzungen. Im Supabase SQL Editor einmal ausführen.

-- FBO-ID der Leaderin in FLP360 (wird beim ersten Import über den Namen gefunden,
-- kann im Admin korrigiert werden)
alter table leaders add column if not exists flp_id text;

-- Partnerinnen aus FLP360: FBO-ID, Original-Titel, Herkunft
alter table team_members add column if not exists flp_id text;
alter table team_members add column if not exists flp_title text;
alter table team_members add column if not exists source text not null default 'manual';  -- manual | flp
create unique index if not exists team_members_leader_flp_key on team_members (leader_id, flp_id);

-- Monatswerte aus FLP360 je Leaderin
alter table monthly_actuals add column if not exists personal_cc numeric(10,3);
alter table monthly_actuals add column if not exists flp_synced_at timestamptz;

-- Protokoll je Import: welche Leaderin gefunden wurde, wie viele Partnerinnen
alter table flp_exports add column if not exists sync_report jsonb;

notify pgrst, 'reload schema';
