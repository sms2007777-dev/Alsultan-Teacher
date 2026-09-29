CREATE TABLE public.teacher_schedule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  day smallint NOT NULL CHECK (day BETWEEN 0 AND 4),
  period smallint NOT NULL CHECK (period BETWEEN 1 AND 7),
  subject text NOT NULL DEFAULT '',
  grade text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, day, period)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_schedule TO authenticated;
GRANT ALL ON public.teacher_schedule TO service_role;
ALTER TABLE public.teacher_schedule ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage schedule" ON public.teacher_schedule FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Teacher reads own schedule" ON public.teacher_schedule FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = teacher_schedule.teacher_id AND t.user_id = auth.uid()));

CREATE TABLE public.substitutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_date date NOT NULL,
  period smallint NOT NULL CHECK (period BETWEEN 1 AND 7),
  absent_teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  substitute_teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  subject text NOT NULL DEFAULT '',
  grade text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sub_date, period, absent_teacher_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.substitutions TO authenticated;
GRANT ALL ON public.substitutions TO service_role;
ALTER TABLE public.substitutions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage substitutions" ON public.substitutions FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Teacher reads own substitutions" ON public.substitutions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = substitutions.substitute_teacher_id AND t.user_id = auth.uid()));