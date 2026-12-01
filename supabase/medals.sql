-- Monats-Medaillen (Dez 2026): Platz 1 Platin, 2 Gold, 3 Silber in den vier Rankings.
-- Wird am 1. jedes Monats automatisch für den Vormonat vergeben.
-- Im Supabase SQL Editor einmal ausführen.
create table if not exists leader_medals (
  id bigserial primary key,
  leader_id uuid not null references leaders(id) on delete cascade,
  month date not null,                 -- immer der 1. des Monats
  ranking_key text not null,           -- personal_cc | calls | eigen_cc | four_cc
  place int not null check (place between 1 and 3),
  value numeric(12,3),
  detail text,
  awarded_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (leader_id, month, ranking_key)
);
alter table leader_medals enable row level security;
create index if not exists leader_medals_month on leader_medals (month);
