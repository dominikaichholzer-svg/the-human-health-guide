-- Jahresplanung 2027 (Dominik + Chris), Seite /jahresplanung.
-- Dominik kommt mit seinem Admin-Login rein, Chris mit eigenem Passwort (jp_users).
-- Im Supabase SQL Editor einmal ausführen. Die Startdaten (Inhalte der Planung)
-- liegen bewusst NICHT im Repository, weil es öffentlich ist.

create table if not exists jp_items (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('task', 'milestone', 'idea')),
  title text not null,
  detail text,
  area text not null default 'Sonstiges',   -- Gruppen, Incentives, Events, Promo, C9, Kathrin, Sonstiges
  start_date date,                          -- Termin: Beginn (leer = Termin offen)
  end_date date,                            -- Aufgabe: Frist / Termin: Ende
  prio text check (prio in ('hoch', 'mittel', 'niedrig')),
  status text not null default 'offen' check (status in ('offen', 'in_arbeit', 'erledigt')),
  owner text check (owner in ('Dominik', 'Chris', 'Beide')),
  highlight boolean not null default false, -- Termin besonders hervorheben
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jp_items_type_idx on jp_items (type, end_date);
alter table jp_items enable row level security;

-- Zugänge außer Dominik (aktuell nur Chris)
create table if not exists jp_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,                       -- so wird die Person angezeigt, z. B. "Chris"
  username text not null unique,            -- Login, klein geschrieben
  password_hash text,                       -- scrypt, leer bis zur Einrichtung
  setup_token_hash text,                    -- Einrichtungslink (nur Hash)
  setup_expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table jp_users enable row level security;

create table if not exists jp_sessions (
  id bigserial primary key,
  user_id uuid not null references jp_users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table jp_sessions enable row level security;

-- Chris anlegen (Einrichtungslink erzeugt Dominik auf der Seite)
insert into jp_users (name, username) values ('Chris', 'chris')
on conflict (username) do nothing;
