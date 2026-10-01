CREATE TABLE public.class_visit_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year text NOT NULL DEFAULT '1448',
  semester smallint NOT NULL CHECK (semester IN (1, 2)),
  visit_count smallint NOT NULL DEFAULT 2 CHECK (visit_count IN (1, 2)),
  is_approved boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (academic_year, semester)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_visit_plans TO authenticated;
GRANT ALL ON public.class_visit_plans TO service_role;
ALTER TABLE public.class_visit_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage class visit plans" ON public.class_visit_plans FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER class_visit_plans_set_updated_at BEFORE UPDATE ON public.class_visit_plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.class_visit_plan_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.class_visit_plans(id) ON DELETE CASCADE,
  visit_no smallint NOT NULL CHECK (visit_no > 0),
  day_name text NOT NULL DEFAULT '',
  visit_date date,
  teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  signature text NOT NULL DEFAULT '',
  allow_teacher_duplicate boolean NOT NULL DEFAULT false,
  allow_date_duplicate boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, visit_no)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_visit_plan_entries TO authenticated;
GRANT ALL ON public.class_visit_plan_entries TO service_role;
ALTER TABLE public.class_visit_plan_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage class visit plan entries" ON public.class_visit_plan_entries FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER class_visit_plan_entries_set_updated_at BEFORE UPDATE ON public.class_visit_plan_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX class_visit_plan_entries_plan_order ON public.class_visit_plan_entries(plan_id, visit_no);