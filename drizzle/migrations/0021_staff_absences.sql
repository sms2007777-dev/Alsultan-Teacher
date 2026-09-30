CREATE TABLE public.staff_absences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  absence_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_absences TO authenticated;
GRANT ALL ON public.staff_absences TO service_role;
ALTER TABLE public.staff_absences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage staff absences" ON public.staff_absences FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));