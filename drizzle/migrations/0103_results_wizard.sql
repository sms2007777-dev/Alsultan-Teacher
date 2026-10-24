ALTER TABLE public.result_analyses ADD COLUMN IF NOT EXISTS wizard jsonb;
CREATE TABLE public.results_defaults (id int PRIMARY KEY DEFAULT 1, info jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT results_defaults_single CHECK (id = 1));
GRANT SELECT, INSERT, UPDATE ON public.results_defaults TO authenticated;
GRANT ALL ON public.results_defaults TO service_role;
ALTER TABLE public.results_defaults ENABLE ROW LEVEL SECURITY;
CREATE POLICY "signed in read results defaults" ON public.results_defaults FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff insert results defaults" ON public.results_defaults FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher'));
CREATE POLICY "staff update results defaults" ON public.results_defaults FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher')) WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher'));
INSERT INTO public.results_defaults (id) VALUES (1) ON CONFLICT DO NOTHING;