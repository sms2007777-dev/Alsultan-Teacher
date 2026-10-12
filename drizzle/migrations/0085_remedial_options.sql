CREATE TABLE public.remedial_options (
  id integer PRIMARY KEY DEFAULT 1,
  weaknesses jsonb NOT NULL DEFAULT '[]'::jsonb,
  causes jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT remedial_options_single CHECK (id = 1)
);
GRANT SELECT, INSERT, UPDATE ON public.remedial_options TO authenticated;
GRANT ALL ON public.remedial_options TO service_role;
ALTER TABLE public.remedial_options ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated read remedial options" ON public.remedial_options FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins and teachers insert remedial options" ON public.remedial_options FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'teacher'));
CREATE POLICY "admins and teachers update remedial options" ON public.remedial_options FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'teacher'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'teacher'));