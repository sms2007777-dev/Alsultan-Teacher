CREATE TABLE public.omr_exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subject text NOT NULL,
  grade text NOT NULL,
  section text NOT NULL DEFAULT '',
  teacher_id uuid,
  teacher_name text NOT NULL DEFAULT '',
  academic_year text NOT NULL DEFAULT '1448',
  question_count int NOT NULL CHECK (question_count IN (20,40,60)),
  option_count int NOT NULL DEFAULT 4 CHECK (option_count BETWEEN 2 AND 5),
  answer_key jsonb NOT NULL DEFAULT '[]'::jsonb,
  locked boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.omr_exams TO authenticated;
GRANT ALL ON public.omr_exams TO service_role;
ALTER TABLE public.omr_exams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read omr exams" ON public.omr_exams FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins insert omr exams" ON public.omr_exams FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins update unlocked omr exams" ON public.omr_exams FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins delete unlocked omr exams" ON public.omr_exams FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')) AND NOT locked);