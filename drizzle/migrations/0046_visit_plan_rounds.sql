ALTER TABLE public.class_visit_plans ADD COLUMN visit_round smallint NOT NULL DEFAULT 1;
ALTER TABLE public.class_visit_plans DROP CONSTRAINT IF EXISTS class_visit_plans_academic_year_semester_key;
ALTER TABLE public.class_visit_plans ADD CONSTRAINT class_visit_plans_year_sem_round_key UNIQUE (academic_year, semester, visit_round);
COMMENT ON COLUMN public.class_visit_plans.visit_count IS 'DEPRECATED: replaced by visit_round (one plan per round)';