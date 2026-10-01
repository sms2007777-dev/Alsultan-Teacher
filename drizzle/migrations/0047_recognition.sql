CREATE TABLE public.recognitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  rec_date date NOT NULL DEFAULT CURRENT_DATE,
  reason text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'شكر وتقدير',
  notes text NOT NULL DEFAULT '',
  indicators jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recognitions TO authenticated;
GRANT ALL ON public.recognitions TO service_role;
ALTER TABLE public.recognitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "supervisors manage recognitions" ON public.recognitions FOR ALL TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff'))
WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff'));

CREATE TABLE public.recognition_settings (
  id integer PRIMARY KEY DEFAULT 1,
  weights jsonb NOT NULL DEFAULT '{}'::jsonb,
  disabled jsonb NOT NULL DEFAULT '[]'::jsonb,
  threshold integer NOT NULL DEFAULT 80,
  cooldown_days integer NOT NULL DEFAULT 14,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.recognition_settings TO authenticated;
GRANT ALL ON public.recognition_settings TO service_role;
ALTER TABLE public.recognition_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "supervisors manage recognition settings" ON public.recognition_settings FOR ALL TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff'))
WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff'));

CREATE TABLE public.recognition_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  period_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, period_key)
);
GRANT SELECT, INSERT, DELETE ON public.recognition_alerts TO authenticated;
GRANT ALL ON public.recognition_alerts TO service_role;
ALTER TABLE public.recognition_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "supervisors manage recognition alerts" ON public.recognition_alerts FOR ALL TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff'))
WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff'));