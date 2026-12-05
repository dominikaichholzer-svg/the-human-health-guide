-- Login für das Mini-Dashboard "Mein Stand" (/stand), Dez 2026.
-- Partnerinnen melden sich mit ihrem Namen und einem selbst gewählten Passwort an.
-- Beim ersten Mal öffnen sie ihren persönlichen Link (/stand#k=<Zugangscode>) und wählen ihr Passwort.
-- Nur Ergänzungen. Im Supabase SQL Editor einmal ausführen.

create table if not exists stand_logins (
  slug text primary key,                 -- Schlüssel aus _lib/incentive-people.js
  password_hash text not null,           -- scrypt, nie Klartext
  password_set_at timestamptz not null default now()
);
alter table stand_logins enable row level security;

-- Sitzungen: auf dem Gerät liegt ein Zufallswert, hier nur dessen sha256-Hash
create table if not exists stand_sessions (
  token_hash text primary key,
  slug text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table stand_sessions enable row level security;
create index if not exists stand_sessions_slug_idx on stand_sessions (slug);

-- Passwort vergessen: Zeile in stand_logins löschen, dann legt sie mit dem
-- Zugangscode ein neues fest.

notify pgrst, 'reload schema';
