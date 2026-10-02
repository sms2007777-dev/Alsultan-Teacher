CREATE TABLE public.perf_templates (
  category text PRIMARY KEY,
  file_name text NOT NULL DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.perf_templates TO authenticated;
GRANT ALL ON public.perf_templates TO service_role;
ALTER TABLE public.perf_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "perf_templates read" ON public.perf_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY "perf_templates admin insert" ON public.perf_templates FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "perf_templates admin update" ON public.perf_templates FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "perf_templates admin delete" ON public.perf_templates FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.perf_cv (
  user_id uuid PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.perf_cv TO authenticated;
GRANT ALL ON public.perf_cv TO service_role;
ALTER TABLE public.perf_cv ENABLE ROW LEVEL SECURITY;
CREATE POLICY "perf_cv own" ON public.perf_cv FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE public.perf_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  category text NOT NULL,
  item_no text NOT NULL,
  path text NOT NULL,
  name text NOT NULL DEFAULT '',
  mime text NOT NULL DEFAULT '',
  size integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX perf_evidence_user_idx ON public.perf_evidence(user_id, category);
GRANT SELECT, INSERT, DELETE ON public.perf_evidence TO authenticated;
GRANT ALL ON public.perf_evidence TO service_role;
ALTER TABLE public.perf_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY "perf_evidence own" ON public.perf_evidence FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE public.perf_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  action text NOT NULL,
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.perf_log TO authenticated;
GRANT ALL ON public.perf_log TO service_role;
ALTER TABLE public.perf_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "perf_log insert own" ON public.perf_log FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "perf_log read" ON public.perf_log FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

CREATE POLICY "perf files own read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'perf-evidence' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "perf files own insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'perf-evidence' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "perf files own delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'perf-evidence' AND (storage.foldername(name))[1] = auth.uid()::text);