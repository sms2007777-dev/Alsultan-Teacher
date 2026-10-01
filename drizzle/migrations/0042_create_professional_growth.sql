CREATE TABLE public.pd_surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience text NOT NULL DEFAULT 'teacher',
  title text NOT NULL DEFAULT '',
  intro text NOT NULL DEFAULT '',
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text,'-',''),
  is_open boolean NOT NULL DEFAULT true,
  overall_analysis jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pd_surveys TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pd_surveys TO authenticated;
GRANT ALL ON public.pd_surveys TO service_role;
ALTER TABLE public.pd_surveys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage surveys" ON public.pd_surveys FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "anyone reads open surveys" ON public.pd_surveys FOR SELECT TO anon, authenticated USING (is_open);

CREATE TABLE public.pd_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES public.pd_surveys(id) ON DELETE CASCADE,
  respondent_name text NOT NULL DEFAULT '',
  respondent_role text NOT NULL DEFAULT '',
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  analysis jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT ON public.pd_responses TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pd_responses TO authenticated;
GRANT ALL ON public.pd_responses TO service_role;
ALTER TABLE public.pd_responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage responses" ON public.pd_responses FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "submit to open survey" ON public.pd_responses FOR INSERT TO anon, authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.pd_surveys s WHERE s.id = survey_id AND s.is_open) AND length(respondent_name) BETWEEN 2 AND 120);

CREATE TABLE public.pd_plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task text NOT NULL DEFAULT '',
  activity_type text NOT NULL DEFAULT '',
  exec_date text NOT NULL DEFAULT '',
  method text NOT NULL DEFAULT '',
  targets text NOT NULL DEFAULT '',
  owner text NOT NULL DEFAULT '',
  indicator text NOT NULL DEFAULT '',
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pd_plan_items TO authenticated;
GRANT ALL ON public.pd_plan_items TO service_role;
ALTER TABLE public.pd_plan_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage plan" ON public.pd_plan_items FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));