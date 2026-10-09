CREATE TABLE public.period_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  followup_date date NOT NULL,
  day_name text NOT NULL DEFAULT '',
  grade text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  violation text NOT NULL DEFAULT 'late_entry',
  lesson_type text NOT NULL DEFAULT 'basic',
  minutes integer NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  action text NOT NULL DEFAULT 'alert_sign',
  action_note text NOT NULL DEFAULT '',
  signature text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, followup_date, grade, section, violation, lesson_type)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.period_followups TO authenticated;
GRANT ALL ON public.period_followups TO service_role;
ALTER TABLE public.period_followups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage period followups" ON public.period_followups FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "teacher reads own period followups" ON public.period_followups FOR SELECT TO authenticated
  USING (teacher_id = public.my_teacher_id());
CREATE TRIGGER period_followups_set_updated_at BEFORE UPDATE ON public.period_followups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();