CREATE TABLE public.school_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  title text NOT NULL DEFAULT '',
  file_path text,
  file_name text NOT NULL DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_plans TO authenticated;
GRANT ALL ON public.school_plans TO service_role;
ALTER TABLE public.school_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage school plans" ON public.school_plans FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins read school plan files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'school-plans' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins upload school plan files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'school-plans' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update school plan files" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'school-plans' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete school plan files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'school-plans' AND public.has_role(auth.uid(), 'admin'));