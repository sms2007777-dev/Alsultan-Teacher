CREATE TABLE public.exam_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('completion','questions','committee','proctor','form')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_records_kind_idx ON public.exam_records(kind);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_records TO authenticated;
GRANT ALL ON public.exam_records TO service_role;
ALTER TABLE public.exam_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage exam records" ON public.exam_records FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER exam_records_updated BEFORE UPDATE ON public.exam_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE POLICY "admins manage exam forms files" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'exam-forms' AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (bucket_id = 'exam-forms' AND public.has_role(auth.uid(), 'admin'));