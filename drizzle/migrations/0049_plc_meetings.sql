CREATE TABLE public.plc_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year text NOT NULL DEFAULT '1448',
  title text NOT NULL DEFAULT '',
  meeting_date date,
  day_name text NOT NULL DEFAULT '',
  leader_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  member_ids uuid[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'planned',
  completed_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plc_meetings TO authenticated;
GRANT ALL ON public.plc_meetings TO service_role;
ALTER TABLE public.plc_meetings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage plc" ON public.plc_meetings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER plc_meetings_set_updated_at BEFORE UPDATE ON public.plc_meetings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();