CREATE TABLE public.plc_session_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year text NOT NULL DEFAULT '1448',
  session_no integer,
  topic text NOT NULL DEFAULT '',
  pd_tool text NOT NULL DEFAULT '',
  executor_categories text[] NOT NULL DEFAULT '{}',
  target_categories text[] NOT NULL DEFAULT '{}',
  specialization text NOT NULL DEFAULT '',
  session_date date,
  day_name text NOT NULL DEFAULT '',
  attendees_count integer,
  venue text NOT NULL DEFAULT '',
  executor_name text NOT NULL DEFAULT '',
  objectives text[] NOT NULL DEFAULT '{}',
  results text[] NOT NULL DEFAULT '{}',
  attendee_names text[] NOT NULL DEFAULT '{}',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plc_session_reports TO authenticated;
GRANT ALL ON public.plc_session_reports TO service_role;
ALTER TABLE public.plc_session_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage plc session reports" ON public.plc_session_reports FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER plc_session_reports_updated BEFORE UPDATE ON public.plc_session_reports FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();