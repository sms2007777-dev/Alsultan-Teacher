CREATE TABLE public.quality_surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_key text NOT NULL DEFAULT 'custom',
  title text NOT NULL,
  idea text NOT NULL DEFAULT '',
  audience text NOT NULL DEFAULT '',
  intro text NOT NULL DEFAULT '',
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text,'-',''),
  is_open boolean NOT NULL DEFAULT false,
  overall_analysis jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.quality_surveys TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quality_surveys TO authenticated;
GRANT ALL ON public.quality_surveys TO service_role;
ALTER TABLE public.quality_surveys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage quality surveys" ON public.quality_surveys FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "anyone reads open quality surveys" ON public.quality_surveys FOR SELECT TO anon, authenticated USING (is_open);

CREATE TABLE public.quality_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_id uuid NOT NULL REFERENCES public.quality_surveys(id) ON DELETE CASCADE,
  respondent_name text NOT NULL DEFAULT '',
  respondent_role text NOT NULL DEFAULT '',
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  analysis jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT ON public.quality_responses TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quality_responses TO authenticated;
GRANT ALL ON public.quality_responses TO service_role;
ALTER TABLE public.quality_responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage quality responses" ON public.quality_responses FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "submit to open quality survey" ON public.quality_responses FOR INSERT TO anon, authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.quality_surveys s WHERE s.id = survey_id AND s.is_open) AND length(respondent_name) <= 120);