CREATE TABLE public.result_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT '',
  plan_title text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  grade text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  exam_type text NOT NULL DEFAULT '',
  exam_date date,
  max_score numeric NOT NULL DEFAULT 100,
  target_pct numeric NOT NULL DEFAULT 80,
  thresholds jsonb NOT NULL DEFAULT '{"struggling":50,"low":65,"mid":85}'::jsonb,
  students jsonb NOT NULL DEFAULT '[]'::jsonb,
  ai jsonb,
  baseline_id uuid REFERENCES public.result_analyses(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.result_analyses TO authenticated;
GRANT ALL ON public.result_analyses TO service_role;
ALTER TABLE public.result_analyses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own or admin" ON public.result_analyses FOR ALL TO authenticated
  USING (created_by = auth.uid() OR public.has_role(auth.uid(),'admin'))
  WITH CHECK (created_by = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE TRIGGER result_analyses_set_updated_at BEFORE UPDATE ON public.result_analyses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();