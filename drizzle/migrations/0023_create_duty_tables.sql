CREATE TABLE public.duty_roster (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  duty_date date NOT NULL UNIQUE,
  person_id uuid NOT NULL,
  person_name text NOT NULL,
  is_staff boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.duty_roster TO authenticated;
GRANT ALL ON public.duty_roster TO service_role;
ALTER TABLE public.duty_roster ENABLE ROW LEVEL SECURITY;
CREATE POLICY "duty_roster read" ON public.duty_roster FOR SELECT TO authenticated USING (true);
CREATE POLICY "duty_roster admin" ON public.duty_roster FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.duty_swaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_date date NOT NULL,
  from_name text NOT NULL,
  to_date date NOT NULL,
  to_name text NOT NULL,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.duty_swaps TO authenticated;
GRANT ALL ON public.duty_swaps TO service_role;
ALTER TABLE public.duty_swaps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "duty_swaps read" ON public.duty_swaps FOR SELECT TO authenticated USING (true);
CREATE POLICY "duty_swaps admin" ON public.duty_swaps FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.duty_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  duty_date date NOT NULL,
  person_name text NOT NULL DEFAULT '',
  checks jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text NOT NULL DEFAULT '',
  suggestions text NOT NULL DEFAULT '',
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.duty_reports TO authenticated;
GRANT ALL ON public.duty_reports TO service_role;
ALTER TABLE public.duty_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "duty_reports read" ON public.duty_reports FOR SELECT TO authenticated USING (true);
CREATE POLICY "duty_reports insert" ON public.duty_reports FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "duty_reports manage" ON public.duty_reports FOR ALL TO authenticated USING (created_by = auth.uid() OR public.has_role(auth.uid(),'admin')) WITH CHECK (created_by = auth.uid() OR public.has_role(auth.uid(),'admin'));