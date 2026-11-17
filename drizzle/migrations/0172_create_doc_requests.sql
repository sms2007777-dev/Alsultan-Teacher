CREATE TABLE public.doc_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  audience text NOT NULL CHECK (audience IN ('teachers','staff','parents','students')),
  target_all boolean NOT NULL DEFAULT true,
  targets uuid[] NOT NULL DEFAULT '{}',
  expected_count integer,
  start_date date NOT NULL DEFAULT current_date,
  due_date date NOT NULL,
  allow_image boolean NOT NULL DEFAULT true,
  allow_pdf boolean NOT NULL DEFAULT true,
  allow_multiple boolean NOT NULL DEFAULT false,
  allow_update boolean NOT NULL DEFAULT false,
  closed boolean NOT NULL DEFAULT false,
  token_hash text,
  reminder_at timestamptz,
  reminder_targets uuid[] NOT NULL DEFAULT '{}',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doc_requests TO authenticated;
GRANT ALL ON public.doc_requests TO service_role;
ALTER TABLE public.doc_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage doc requests" ON public.doc_requests FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "targets read doc requests" ON public.doc_requests FOR SELECT TO authenticated
  USING (audience IN ('teachers','staff') AND auth.uid() = ANY(targets) AND start_date <= current_date);
CREATE TRIGGER doc_requests_updated BEFORE UPDATE ON public.doc_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.doc_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.doc_requests(id) ON DELETE CASCADE,
  user_id uuid,
  submitter_name text NOT NULL DEFAULT '',
  student_name text NOT NULL DEFAULT '',
  grade text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  dedupe_key text,
  files jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','returned')),
  review_note text NOT NULL DEFAULT '',
  reviewed_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX doc_submissions_user_uq ON public.doc_submissions(request_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX doc_submissions_public_uq ON public.doc_submissions(request_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doc_submissions TO authenticated;
GRANT ALL ON public.doc_submissions TO service_role;
ALTER TABLE public.doc_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manage doc submissions" ON public.doc_submissions FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "own doc submissions read" ON public.doc_submissions FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own doc submissions insert" ON public.doc_submissions FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own doc submissions update" ON public.doc_submissions FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.doc_submission_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.doc_requests;
BEGIN
  IF auth.role() = 'service_role' OR public.has_role(auth.uid(),'admin') THEN
    NEW.updated_at := now(); RETURN NEW;
  END IF;
  SELECT * INTO r FROM public.doc_requests WHERE id = NEW.request_id;
  IF r.id IS NULL OR r.audience NOT IN ('teachers','staff') OR NOT (auth.uid() = ANY(r.targets)) THEN RAISE EXCEPTION 'هذا الطلب غير موجه إليك'; END IF;
  IF r.closed OR current_date < r.start_date OR current_date > r.due_date THEN RAISE EXCEPTION 'الطلب مغلق'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.request_id <> OLD.request_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'تعديل غير مسموح'; END IF;
    IF OLD.status = 'approved' OR (OLD.status = 'submitted' AND NOT r.allow_update) THEN RAISE EXCEPTION 'لا يسمح بتحديث الرفع لهذا الطلب'; END IF;
  END IF;
  NEW.status := 'submitted'; NEW.review_note := COALESCE(CASE WHEN TG_OP='UPDATE' THEN OLD.review_note END, '');
  NEW.reviewed_at := NULL; NEW.submitted_at := now(); NEW.updated_at := now(); NEW.dedupe_key := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER doc_submission_guard BEFORE INSERT OR UPDATE ON public.doc_submissions FOR EACH ROW EXECUTE FUNCTION public.doc_submission_guard();

CREATE POLICY "doc files admin" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'doc-requests' AND public.has_role(auth.uid(),'admin'))
  WITH CHECK (bucket_id = 'doc-requests' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "doc files own read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'doc-requests' AND (storage.foldername(name))[2] = auth.uid()::text);
CREATE POLICY "doc files own insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'doc-requests' AND (storage.foldername(name))[2] = auth.uid()::text
    AND EXISTS (SELECT 1 FROM public.doc_requests r WHERE r.id::text = (storage.foldername(name))[1] AND auth.uid() = ANY(r.targets) AND NOT r.closed AND current_date BETWEEN r.start_date AND r.due_date));