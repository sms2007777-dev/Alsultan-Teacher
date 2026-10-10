CREATE TABLE public.conduct_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.conduct_settings TO authenticated;
GRANT ALL ON public.conduct_settings TO service_role;
ALTER TABLE public.conduct_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage conduct settings" ON public.conduct_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER conduct_settings_updated BEFORE UPDATE ON public.conduct_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();