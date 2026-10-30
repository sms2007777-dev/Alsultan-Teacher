CREATE TABLE public.school_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'admin',
  report_type text NOT NULL DEFAULT '',
  template text NOT NULL DEFAULT 'royal',
  academic_year text NOT NULL DEFAULT '1448',
  semester text NOT NULL DEFAULT 'الأول',
  date_from date,
  date_to date,
  responsible text NOT NULL DEFAULT '',
  audience text NOT NULL DEFAULT '',
  purpose text NOT NULL DEFAULT '',
  sources text[] NOT NULL DEFAULT '{}',
  targets jsonb NOT NULL DEFAULT '[]',
  manual_rows jsonb NOT NULL DEFAULT '[]',
  galleries jsonb NOT NULL DEFAULT '[]',
  recommendations text NOT NULL DEFAULT '',
  conclusion text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft',
  approved_at timestamptz,
  shared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_reports TO authenticated;
GRANT ALL ON public.school_reports TO service_role;
ALTER TABLE public.school_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "reports owner or admin" ON public.school_reports FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "reports shared read" ON public.school_reports FOR SELECT TO authenticated
  USING (shared AND status = 'approved');
CREATE TRIGGER school_reports_updated BEFORE UPDATE ON public.school_reports FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE POLICY "school-reports files rw" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'school-reports' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.has_role(auth.uid(), 'admin')))
  WITH CHECK (bucket_id = 'school-reports' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.has_role(auth.uid(), 'admin')));
CREATE POLICY "school-reports shared read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'school-reports' AND EXISTS (SELECT 1 FROM public.school_reports r WHERE r.shared AND r.status='approved' AND r.galleries::text LIKE '%' || storage.objects.name || '%'));