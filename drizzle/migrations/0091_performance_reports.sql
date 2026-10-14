CREATE TABLE public.performance_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(), title text NOT NULL DEFAULT 'تقرير جديد', teacher_name text NOT NULL DEFAULT '', school_name text NOT NULL DEFAULT '', academic_year text NOT NULL DEFAULT '1448', cover text NOT NULL DEFAULT 'navy-gold', outline jsonb NOT NULL DEFAULT '[]', revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.performance_reports TO authenticated;
GRANT ALL ON public.performance_reports TO service_role;
ALTER TABLE public.performance_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY reports_owner ON public.performance_reports FOR ALL TO authenticated USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());
CREATE POLICY reports_admin_read ON public.performance_reports FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE INDEX performance_reports_owner_idx ON public.performance_reports(user_id,created_at);
CREATE TABLE public.performance_report_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), report_id uuid NOT NULL REFERENCES public.performance_reports(id) ON DELETE CASCADE, section_id text NOT NULL, name text NOT NULL, path text NOT NULL UNIQUE, mime text NOT NULL, size bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.performance_report_files TO authenticated;
GRANT ALL ON public.performance_report_files TO service_role;
ALTER TABLE public.performance_report_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_files_owner ON public.performance_report_files FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.performance_reports r WHERE r.id=report_id AND r.user_id=auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.performance_reports r WHERE r.id=report_id AND r.user_id=auth.uid()) AND split_part(path,'/',1)=auth.uid()::text AND split_part(path,'/',2)=report_id::text);
CREATE POLICY report_files_admin_read ON public.performance_report_files FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE INDEX report_files_report_idx ON public.performance_report_files(report_id,created_at);
CREATE POLICY performance_reports_storage_owner ON storage.objects FOR ALL TO authenticated USING (bucket_id='performance-reports' AND (storage.foldername(name))[1]=auth.uid()::text) WITH CHECK (bucket_id='performance-reports' AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY performance_reports_storage_admin_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='performance-reports' AND public.has_role(auth.uid(),'admin'));