CREATE TABLE public.grading_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id),
  visit_date date NOT NULL DEFAULT current_date,
  follow_type text NOT NULL CHECK (follow_type IN ('books','notebooks','both')),
  result text NOT NULL CHECK (result IN ('committed','partial','not')),
  notes text NOT NULL DEFAULT '',
  feedback text NOT NULL DEFAULT '',
  photos jsonb NOT NULL DEFAULT '[]'::jsonb,
  observer_id uuid NOT NULL DEFAULT auth.uid(),
  observer_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.grading_followups TO authenticated;
GRANT ALL ON public.grading_followups TO service_role;
ALTER TABLE public.grading_followups ENABLE ROW LEVEL SECURITY;
CREATE INDEX grading_followups_teacher_idx ON public.grading_followups (teacher_id, visit_date DESC);
CREATE POLICY "grading read" ON public.grading_followups FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')) OR teacher_id = ANY (public.my_teacher_ids()));
CREATE POLICY "grading insert" ON public.grading_followups FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) AND observer_id = (select auth.uid()));

CREATE POLICY "grading photos insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'grading-followups' AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "grading photos read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'grading-followups' AND ((select public.has_role((select auth.uid()), 'admin')) OR ((storage.foldername(name))[1])::uuid = ANY (public.my_teacher_ids())));