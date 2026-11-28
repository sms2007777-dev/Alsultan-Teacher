ALTER TABLE public.school_plans ADD COLUMN plan_kind text NOT NULL DEFAULT 'plan';
ALTER TABLE public.school_plans ADD CONSTRAINT school_plans_kind_check CHECK (plan_kind IN ('plan', 'noor_programs'));
ALTER TABLE public.school_plans ADD CONSTRAINT school_plans_noor_category_check CHECK (plan_kind <> 'noor_programs' OR category IN ('counselor', 'health'));
CREATE UNIQUE INDEX school_plans_noor_category_idx ON public.school_plans(category) WHERE plan_kind = 'noor_programs';
COMMENT ON COLUMN public.school_plans.plan_kind IS 'Separates existing school plans from mentor Noor program follow-up; access remains category scoped.';