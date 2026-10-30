CREATE TABLE public.execution_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  report_type text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  executor text NOT NULL DEFAULT '',
  exec_date date,
  place text NOT NULL DEFAULT '',
  audience text NOT NULL DEFAULT '',
  beneficiaries integer,
  participants jsonb NOT NULL DEFAULT '[]',
  objectives text NOT NULL DEFAULT '',
  procedure text NOT NULL DEFAULT '',
  results text NOT NULL DEFAULT '',
  recommendations text NOT NULL DEFAULT '',
  intro text NOT NULL DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]',
  academic_year text NOT NULL DEFAULT '1448',
  semester text NOT NULL DEFAULT 'الأول',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.execution_reports TO authenticated;
GRANT ALL ON public.execution_reports TO service_role;
ALTER TABLE public.execution_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "exec reports owner or admin" ON public.execution_reports FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER execution_reports_updated BEFORE UPDATE ON public.execution_reports FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.execution_report_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.execution_report_types TO authenticated;
GRANT ALL ON public.execution_report_types TO service_role;
ALTER TABLE public.execution_report_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "exec types read" ON public.execution_report_types FOR SELECT TO authenticated USING (true);
CREATE POLICY "exec types insert" ON public.execution_report_types FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND length(trim(name)) BETWEEN 2 AND 120);
CREATE POLICY "exec types delete" ON public.execution_report_types FOR DELETE TO authenticated USING (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'));