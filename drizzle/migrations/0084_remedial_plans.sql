CREATE TABLE public.remedial_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  student_name text NOT NULL,
  grade text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  teacher_name text NOT NULL DEFAULT '',
  plan_date date NOT NULL DEFAULT CURRENT_DATE,
  term text NOT NULL DEFAULT '',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.remedial_plans TO authenticated;
GRANT ALL ON public.remedial_plans TO service_role;
ALTER TABLE public.remedial_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own or admin remedial plans" ON public.remedial_plans FOR ALL TO authenticated
USING (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'))
WITH CHECK (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER remedial_plans_updated BEFORE UPDATE ON public.remedial_plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();