CREATE TABLE public.curriculum_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  academic_year text NOT NULL DEFAULT '1448',
  semester smallint NOT NULL DEFAULT 1,
  week_no integer,
  issue text NOT NULL DEFAULT '',
  action text NOT NULL CHECK (length(trim(action)) > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
  followup text NOT NULL DEFAULT '',
  resolved_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.curriculum_actions TO authenticated;
GRANT ALL ON public.curriculum_actions TO service_role;
ALTER TABLE public.curriculum_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin all curriculum actions" ON public.curriculum_actions FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "teacher reads own curriculum actions" ON public.curriculum_actions FOR SELECT TO authenticated
  USING (teacher_id = public.my_teacher_id());
CREATE TRIGGER curriculum_actions_updated BEFORE UPDATE ON public.curriculum_actions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX curriculum_actions_teacher_idx ON public.curriculum_actions(teacher_id, academic_year, semester);