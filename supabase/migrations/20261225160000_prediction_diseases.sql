-- Heart disease + chronic kidney disease models added 2026-12-25.
-- predictions.disease already stores the disease label per row and has
-- no CHECK constraint, so new labels need no schema change; RLS
-- policies are disease-agnostic and stay untouched. This migration
-- documents the label set and indexes disease lookups for the
-- Risk Queue / history views.
comment on column public.predictions.disease is
  'Disease model label: Diabetes | Heart Disease | Chronic Kidney Disease';
create index if not exists predictions_disease_created_idx
  on public.predictions (disease, created_at desc);
