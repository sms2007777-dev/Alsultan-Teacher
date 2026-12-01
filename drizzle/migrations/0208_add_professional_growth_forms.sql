CREATE TABLE public.pd_forms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  category text NOT NULL DEFAULT 'عام',
  notes text NOT NULL DEFAULT '',
  file_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pd_forms TO authenticated;
GRANT ALL ON public.pd_forms TO service_role;
ALTER TABLE public.pd_forms ENABLE ROW LEVEL SECURITY;
CREATE POLICY pd_forms_read ON public.pd_forms FOR SELECT TO authenticated USING (true);
CREATE POLICY pd_forms_insert ON public.pd_forms FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY pd_forms_update ON public.pd_forms FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY pd_forms_delete ON public.pd_forms FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX pd_forms_created_at_idx ON public.pd_forms (created_at desc);
CREATE INDEX pd_forms_created_by_idx ON public.pd_forms (created_by);
CREATE TRIGGER pd_forms_updated BEFORE UPDATE ON public.pd_forms FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE POLICY growth_form_files_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'growth-forms');
CREATE POLICY growth_form_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'growth-forms' AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY growth_form_files_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'growth-forms' AND (select public.has_role((select auth.uid()), 'admin'))) WITH CHECK (bucket_id = 'growth-forms' AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY growth_form_files_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'growth-forms' AND (select public.has_role((select auth.uid()), 'admin')));