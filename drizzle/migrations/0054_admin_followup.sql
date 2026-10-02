CREATE TABLE public.admin_followup_roles (
  code text PRIMARY KEY,
  person_name text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  tasks jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_followup_roles TO authenticated;
GRANT ALL ON public.admin_followup_roles TO service_role;
ALTER TABLE public.admin_followup_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage followup roles" ON public.admin_followup_roles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.admin_followup_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_code text NOT NULL REFERENCES public.admin_followup_roles(code) ON DELETE CASCADE,
  task_id text NOT NULL,
  mark_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'pending',
  note text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (role_code, task_id, mark_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_followup_marks TO authenticated;
GRANT ALL ON public.admin_followup_marks TO service_role;
ALTER TABLE public.admin_followup_marks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage followup marks" ON public.admin_followup_marks FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));