CREATE TABLE public.permission_compensations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_id uuid NOT NULL REFERENCES public.permission_requests(id) ON DELETE CASCADE,
  period_index integer NOT NULL,
  repaid_date date NOT NULL,
  repaid_period smallint,
  note text NOT NULL DEFAULT '',
  recorded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (permission_id, period_index)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.permission_compensations TO authenticated;
GRANT ALL ON public.permission_compensations TO service_role;
ALTER TABLE public.permission_compensations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage compensations" ON public.permission_compensations FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "owners read own compensations" ON public.permission_compensations FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.permission_requests p WHERE p.id = permission_id));