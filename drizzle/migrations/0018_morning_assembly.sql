CREATE TABLE public.morning_assembly (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  assembly_date date NOT NULL,
  absent boolean NOT NULL DEFAULT false,
  inactive boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, assembly_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.morning_assembly TO authenticated;
GRANT ALL ON public.morning_assembly TO service_role;
ALTER TABLE public.morning_assembly ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage morning assembly" ON public.morning_assembly FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Teacher reads own morning assembly" ON public.morning_assembly FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = morning_assembly.teacher_id AND t.user_id = auth.uid()));