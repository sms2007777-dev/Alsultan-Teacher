CREATE TABLE public.pd_workshops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'ورشة عمل',
  title text NOT NULL,
  place text NOT NULL DEFAULT '',
  exec_date date NOT NULL DEFAULT CURRENT_DATE,
  start_time text NOT NULL DEFAULT '',
  end_time text NOT NULL DEFAULT '',
  presenter text NOT NULL DEFAULT '',
  presenter_role text NOT NULL DEFAULT '',
  attendees jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pd_workshops TO authenticated;
GRANT ALL ON public.pd_workshops TO service_role;
ALTER TABLE public.pd_workshops ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage workshops" ON public.pd_workshops FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));