-- Anonymer Mini-Test der More-Success-Infoseite (feiertags-tief.html), Dez 2026.
-- Nur Antworten, kein Name, keine Nummer, keine Geräte-Kennung.
-- Im Supabase SQL Editor einmal ausführen.
create table if not exists ms_test_answers (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  source text not null default 'feiertags-tief',
  answers jsonb not null
);
alter table ms_test_answers enable row level security;
notify pgrst, 'reload schema';
