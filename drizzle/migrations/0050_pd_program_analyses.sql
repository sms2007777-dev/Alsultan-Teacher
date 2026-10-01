CREATE TABLE public.pd_program_analyses (
  teacher_id uuid PRIMARY KEY REFERENCES public.teachers(id) ON DELETE CASCADE,
  analysis jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pd_program_analyses TO authenticated;
GRANT ALL ON public.pd_program_analyses TO service_role;
ALTER TABLE public.pd_program_analyses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage pd analyses" ON public.pd_program_analyses FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER pd_program_analyses_set_updated_at BEFORE UPDATE ON public.pd_program_analyses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();