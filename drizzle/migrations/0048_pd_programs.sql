CREATE TABLE public.pd_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  name text NOT NULL,
  provider text NOT NULL DEFAULT '',
  date_from date,
  date_to date,
  program_type text NOT NULL DEFAULT 'دورة',
  mode text NOT NULL DEFAULT 'حضوري',
  duration numeric NOT NULL DEFAULT 0,
  duration_unit text NOT NULL DEFAULT 'hours',
  year integer NOT NULL DEFAULT EXTRACT(YEAR FROM now())::int,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pd_programs_teacher_year_idx ON public.pd_programs (teacher_id, year);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pd_programs TO authenticated;
GRANT ALL ON public.pd_programs TO service_role;
ALTER TABLE public.pd_programs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "supervisors manage pd programs" ON public.pd_programs FOR ALL TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff'))
WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff'));
CREATE TRIGGER pd_programs_set_updated_at BEFORE UPDATE ON public.pd_programs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();