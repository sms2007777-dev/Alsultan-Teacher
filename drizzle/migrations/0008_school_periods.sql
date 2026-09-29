CREATE TABLE public.school_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season text NOT NULL CHECK (season IN ('summer','winter')),
  period_no integer NOT NULL,
  label text NOT NULL DEFAULT '',
  start_time text NOT NULL,
  end_time text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (season, period_no)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_periods TO authenticated;
GRANT ALL ON public.school_periods TO service_role;
ALTER TABLE public.school_periods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage periods" ON public.school_periods FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Teachers read periods" ON public.school_periods FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'teacher'));
CREATE POLICY "Teachers read attendance settings" ON public.attendance_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'teacher'));
ALTER TABLE public.teacher_lateness ADD COLUMN period_no integer;