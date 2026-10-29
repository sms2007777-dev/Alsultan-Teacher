CREATE TABLE public.delivery_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT '',
  followup_date date NOT NULL DEFAULT CURRENT_DATE,
  notes text NOT NULL DEFAULT '',
  entries jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_followups TO authenticated;
GRANT ALL ON public.delivery_followups TO service_role;
ALTER TABLE public.delivery_followups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage delivery followups" ON public.delivery_followups FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER delivery_followups_updated BEFORE UPDATE ON public.delivery_followups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();