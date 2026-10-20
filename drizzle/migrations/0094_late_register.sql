CREATE TABLE public.late_register_settings (
  id integer PRIMARY KEY DEFAULT 1,
  levels jsonb NOT NULL DEFAULT '[{"minutes":60,"action":"تنبيه شفوي"},{"minutes":120,"action":"تنبيه خطي 1"},{"minutes":180,"action":"تنبيه خطي 2"},{"minutes":240,"action":"تنبيه خطي 3"},{"minutes":300,"action":"مساءلة"},{"minutes":420,"action":"مساءلة ولفت نظر 1"},{"minutes":840,"action":"مساءلة ولفت نظر 2"},{"minutes":1680,"action":"مساءلة ولفت نظر 2"},{"minutes":2100,"action":"مساءلة ولفت نظر 2"}]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.late_register_settings TO authenticated;
GRANT ALL ON public.late_register_settings TO service_role;
ALTER TABLE public.late_register_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage late register settings" ON public.late_register_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
INSERT INTO public.late_register_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE public.late_register_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid,
  is_staff boolean NOT NULL DEFAULT false,
  person_name text NOT NULL,
  national_id text NOT NULL DEFAULT '',
  specialization text NOT NULL DEFAULT '',
  assignment text NOT NULL DEFAULT '',
  job_title text NOT NULL DEFAULT 'معلم',
  manual_minutes integer,
  actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.late_register_entries TO authenticated;
GRANT ALL ON public.late_register_entries TO service_role;
ALTER TABLE public.late_register_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage late register" ON public.late_register_entries FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER late_register_entries_updated BEFORE UPDATE ON public.late_register_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();