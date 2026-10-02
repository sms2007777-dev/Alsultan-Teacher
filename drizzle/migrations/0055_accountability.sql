CREATE TABLE public.accountability_templates (
  kind text PRIMARY KEY,
  file_name text NOT NULL DEFAULT '',
  path text NOT NULL DEFAULT '',
  fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accountability_templates TO authenticated;
GRANT ALL ON public.accountability_templates TO service_role;
ALTER TABLE public.accountability_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage acc templates" ON public.accountability_templates FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.accountability_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  person_id uuid,
  person_name text NOT NULL DEFAULT '',
  is_staff boolean NOT NULL DEFAULT false,
  national_id text NOT NULL DEFAULT '',
  position text NOT NULL DEFAULT '',
  record_date date NOT NULL DEFAULT CURRENT_DATE,
  date_to date,
  days integer,
  late_type text NOT NULL DEFAULT '',
  late_duration text NOT NULL DEFAULT '',
  "values" jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accountability_records TO authenticated;
GRANT ALL ON public.accountability_records TO service_role;
ALTER TABLE public.accountability_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage acc records" ON public.accountability_records FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER accountability_records_set_updated_at BEFORE UPDATE ON public.accountability_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "admin acc files read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id='accountability' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin acc files insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='accountability' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin acc files update" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id='accountability' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin acc files delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id='accountability' AND public.has_role(auth.uid(),'admin'));