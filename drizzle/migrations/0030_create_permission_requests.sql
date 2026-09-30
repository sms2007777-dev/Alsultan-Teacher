CREATE TABLE public.permission_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL,
  person_name text NOT NULL,
  is_staff boolean NOT NULL DEFAULT false,
  request_date date NOT NULL DEFAULT CURRENT_DATE,
  permission_type text NOT NULL,
  start_time text NOT NULL,
  end_time text NOT NULL,
  reason text NOT NULL DEFAULT '',
  secured_periods jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  admin_note text NOT NULL DEFAULT '',
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT permission_requests_type_valid CHECK (permission_type IN ('without_classes', 'with_secured_classes')),
  CONSTRAINT permission_requests_status_valid CHECK (status IN ('pending', 'approved', 'rejected'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.permission_requests TO authenticated;
GRANT ALL ON public.permission_requests TO service_role;

ALTER TABLE public.permission_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admins manage permission requests"
ON public.permission_requests FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "users read own permission requests"
ON public.permission_requests FOR SELECT TO authenticated
USING (
  created_by = auth.uid()
  OR EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = person_id AND t.user_id = auth.uid() AND is_staff = false)
  OR EXISTS (SELECT 1 FROM public.staff s WHERE s.id = person_id AND s.user_id = auth.uid() AND is_staff = true)
);

CREATE POLICY "users create own permission requests"
ON public.permission_requests FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid()
  AND (
    EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = person_id AND t.user_id = auth.uid() AND is_staff = false)
    OR EXISTS (SELECT 1 FROM public.staff s WHERE s.id = person_id AND s.user_id = auth.uid() AND is_staff = true)
  )
);

CREATE POLICY "users update own pending permission requests"
ON public.permission_requests FOR UPDATE TO authenticated
USING (created_by = auth.uid() AND status = 'pending')
WITH CHECK (created_by = auth.uid() AND status = 'pending');

CREATE POLICY "users delete own pending permission requests"
ON public.permission_requests FOR DELETE TO authenticated
USING (created_by = auth.uid() AND status = 'pending');

CREATE TRIGGER permission_requests_set_updated_at
BEFORE UPDATE ON public.permission_requests
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX permission_requests_date_idx ON public.permission_requests (request_date DESC);
CREATE INDEX permission_requests_person_idx ON public.permission_requests (person_id, is_staff);