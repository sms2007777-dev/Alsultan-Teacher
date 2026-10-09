CREATE TABLE public.curriculum_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year text NOT NULL DEFAULT '1448',
  semester smallint NOT NULL DEFAULT 1 CHECK (semester IN (1,2,3)),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  subject text NOT NULL,
  grade text NOT NULL,
  section text NOT NULL,
  file_name text NOT NULL DEFAULT '',
  is_approved boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (academic_year, semester, teacher_id, subject, grade, section)
);
CREATE TABLE public.curriculum_lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.curriculum_plans(id) ON DELETE CASCADE,
  seq integer NOT NULL DEFAULT 0,
  week_no integer,
  lesson_date date,
  unit text NOT NULL DEFAULT '',
  title text NOT NULL,
  pages text NOT NULL DEFAULT '',
  periods integer NOT NULL DEFAULT 1 CHECK (periods >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX curriculum_lessons_plan_idx ON public.curriculum_lessons(plan_id, seq);
CREATE TABLE public.curriculum_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL UNIQUE REFERENCES public.curriculum_lessons(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('full','partial','not','postponed','ahead')),
  exec_date date NOT NULL DEFAULT CURRENT_DATE,
  note text NOT NULL DEFAULT '',
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  recorded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.curriculum_justifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES public.curriculum_lessons(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('ahead','behind','note')),
  body text NOT NULL CHECK (length(trim(body)) > 0),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX curriculum_just_lesson_idx ON public.curriculum_justifications(lesson_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.curriculum_plans, public.curriculum_lessons, public.curriculum_executions, public.curriculum_justifications TO authenticated;
GRANT ALL ON public.curriculum_plans, public.curriculum_lessons, public.curriculum_executions, public.curriculum_justifications TO service_role;

ALTER TABLE public.curriculum_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_justifications ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.my_curriculum_plan_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(id), '{}') FROM public.curriculum_plans
  WHERE is_approved AND teacher_id = public.my_teacher_id()
$$;
CREATE OR REPLACE FUNCTION public.my_curriculum_lesson_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(l.id), '{}') FROM public.curriculum_lessons l
  JOIN public.curriculum_plans p ON p.id = l.plan_id
  WHERE p.is_approved AND p.teacher_id = public.my_teacher_id()
$$;
GRANT EXECUTE ON FUNCTION public.my_curriculum_plan_ids(), public.my_curriculum_lesson_ids() TO authenticated;

CREATE POLICY "admin all plans" ON public.curriculum_plans FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "teacher reads own approved plans" ON public.curriculum_plans FOR SELECT TO authenticated USING (id = ANY(public.my_curriculum_plan_ids()));
CREATE POLICY "admin all lessons" ON public.curriculum_lessons FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "teacher reads own lessons" ON public.curriculum_lessons FOR SELECT TO authenticated USING (plan_id = ANY(public.my_curriculum_plan_ids()));
CREATE POLICY "admin all executions" ON public.curriculum_executions FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "teacher reads own executions" ON public.curriculum_executions FOR SELECT TO authenticated USING (lesson_id = ANY(public.my_curriculum_lesson_ids()));
CREATE POLICY "admin all justifications" ON public.curriculum_justifications FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "teacher reads own justifications" ON public.curriculum_justifications FOR SELECT TO authenticated USING (teacher_id = public.my_teacher_id());
CREATE POLICY "teacher adds own justifications" ON public.curriculum_justifications FOR INSERT TO authenticated WITH CHECK (teacher_id = public.my_teacher_id() AND created_by = auth.uid() AND lesson_id = ANY(public.my_curriculum_lesson_ids()));
CREATE POLICY "teacher edits own justifications" ON public.curriculum_justifications FOR UPDATE TO authenticated USING (teacher_id = public.my_teacher_id() AND created_by = auth.uid()) WITH CHECK (teacher_id = public.my_teacher_id() AND created_by = auth.uid() AND lesson_id = ANY(public.my_curriculum_lesson_ids()));
CREATE POLICY "teacher deletes own justifications" ON public.curriculum_justifications FOR DELETE TO authenticated USING (teacher_id = public.my_teacher_id() AND created_by = auth.uid());

CREATE OR REPLACE FUNCTION public.curriculum_exec_history()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.history := coalesce(CASE WHEN TG_OP = 'UPDATE' THEN OLD.history END, '[]'::jsonb)
    || jsonb_build_array(jsonb_build_object('status', NEW.status, 'exec_date', NEW.exec_date, 'note', NEW.note, 'by', auth.uid(), 'at', now()));
  RETURN NEW;
END $$;
CREATE TRIGGER curriculum_exec_history_trg BEFORE INSERT OR UPDATE ON public.curriculum_executions FOR EACH ROW EXECUTE FUNCTION public.curriculum_exec_history();
CREATE TRIGGER curriculum_plans_updated BEFORE UPDATE ON public.curriculum_plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER curriculum_just_updated BEFORE UPDATE ON public.curriculum_justifications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();