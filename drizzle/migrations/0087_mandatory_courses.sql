CREATE TABLE public.mandatory_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  circular_date date,
  provider text NOT NULL DEFAULT '',
  attendance jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mandatory_courses TO authenticated;
GRANT ALL ON public.mandatory_courses TO service_role;
ALTER TABLE public.mandatory_courses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage mandatory courses" ON public.mandatory_courses FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));