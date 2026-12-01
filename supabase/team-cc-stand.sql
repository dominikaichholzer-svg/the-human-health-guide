-- Wochenzahlen: Gesamt-CC mit Team im laufenden Monat (laut FLP360), Dez 2026.
-- Zählt für den Rang-Fortschritt. Im Supabase SQL Editor einmal ausführen.
alter table weekly_entries add column if not exists team_cc_stand numeric(10,3);
notify pgrst, 'reload schema';
