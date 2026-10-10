CREATE TABLE public.conduct_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  manual_name text NOT NULL DEFAULT '',
  manual_national_id text NOT NULL DEFAULT '',
  manual_specialization text NOT NULL DEFAULT '',
  follower_role text NOT NULL DEFAULT 'principal',
  follower_name text NOT NULL DEFAULT '',
  followup_date date NOT NULL DEFAULT CURRENT_DATE,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  strengths text NOT NULL DEFAULT '',
  improvements text NOT NULL DEFAULT '',
  recommendations text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conduct_followups TO authenticated;
GRANT ALL ON public.conduct_followups TO service_role;
ALTER TABLE public.conduct_followups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage conduct followups" ON public.conduct_followups FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER conduct_followups_updated BEFORE UPDATE ON public.conduct_followups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();