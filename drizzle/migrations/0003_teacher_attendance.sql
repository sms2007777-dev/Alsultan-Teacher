CREATE TABLE public.teacher_absences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  absence_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, absence_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_absences TO authenticated;
GRANT ALL ON public.teacher_absences TO service_role;
ALTER TABLE public.teacher_absences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage absences" ON public.teacher_absences FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.teacher_lateness (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  late_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('morning','late_entry','early_exit','missed_standby')),
  minutes integer NOT NULL CHECK (minutes > 0),
  excused boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_lateness TO authenticated;
GRANT ALL ON public.teacher_lateness TO service_role;
ALTER TABLE public.teacher_lateness ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage lateness" ON public.teacher_lateness FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));