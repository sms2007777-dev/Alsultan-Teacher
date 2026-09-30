CREATE TABLE public.school_calendar (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  first_week_start date NOT NULL DEFAULT '2026-08-23',
  total_weeks integer NOT NULL DEFAULT 36,
  holidays jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.school_calendar TO authenticated;
GRANT INSERT, UPDATE ON public.school_calendar TO authenticated;
GRANT ALL ON public.school_calendar TO service_role;
ALTER TABLE public.school_calendar ENABLE ROW LEVEL SECURITY;
CREATE POLICY "calendar read" ON public.school_calendar FOR SELECT TO authenticated USING (true);
CREATE POLICY "calendar admin insert" ON public.school_calendar FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "calendar admin update" ON public.school_calendar FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
INSERT INTO public.school_calendar (id) VALUES (1) ON CONFLICT DO NOTHING;