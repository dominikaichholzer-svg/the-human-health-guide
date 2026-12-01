-- Monatsabschluss: Neugeschäft-CC des Monats (CC der neu gesponserten Partnerinnen, laut FLP360).
-- Füllt die Incentives automatisch. Im Supabase SQL Editor einmal ausführen.
alter table monthly_actuals add column if not exists new_cc numeric(10,3);
notify pgrst, 'reload schema';
