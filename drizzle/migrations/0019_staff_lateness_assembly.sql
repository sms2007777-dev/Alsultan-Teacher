-- NOTE: teacher_id here is the person id of a staff (administrative) member, so code can share shapes with the teacher tables.
CREATE TABLE public.staff_lateness (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  late_date date NOT NULL,
  kind text NOT NULL DEFAULT 'morning',
  minutes integer NOT NULL DEFAULT 0,
  excused boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  event_time text,
  season text,
  shift_time text,
  period_no integer
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_lateness TO authenticated;
GRANT ALL ON public.staff_lateness TO service_role;
ALTER TABLE public.staff_lateness ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage staff lateness" ON public.staff_lateness FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Staff reads own lateness" ON public.staff_lateness FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.staff s WHERE s.id = staff_lateness.teacher_id AND s.user_id = auth.uid()));

CREATE TABLE public.staff_assembly (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  assembly_date date NOT NULL,
  absent boolean NOT NULL DEFAULT false,
  inactive boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_assembly TO authenticated;
GRANT ALL ON public.staff_assembly TO service_role;
ALTER TABLE public.staff_assembly ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage staff assembly" ON public.staff_assembly FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Staff reads own assembly" ON public.staff_assembly FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.staff s WHERE s.id = staff_assembly.teacher_id AND s.user_id = auth.uid()));