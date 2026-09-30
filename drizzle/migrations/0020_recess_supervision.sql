CREATE TABLE public.recess_supervision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day smallint NOT NULL,
  person_id uuid NOT NULL,
  person_name text NOT NULL,
  is_staff boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.supervision_settings (
  id integer PRIMARY KEY DEFAULT 1,
  day_counts jsonb NOT NULL DEFAULT '[4,4,4,4,4]'::jsonb,
  excluded jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recess_supervision TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supervision_settings TO authenticated;
GRANT ALL ON public.recess_supervision TO service_role;
GRANT ALL ON public.supervision_settings TO service_role;
ALTER TABLE public.recess_supervision ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supervision_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read supervision" ON public.recess_supervision FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin manage supervision" ON public.recess_supervision FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "read sup settings" ON public.supervision_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin manage sup settings" ON public.supervision_settings FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));