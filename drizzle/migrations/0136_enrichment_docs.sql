CREATE TABLE public.enrichment_docs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  teacher_name text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  students text[] NOT NULL DEFAULT '{}',
  description text NOT NULL,
  doc_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.enrichment_docs TO authenticated;
GRANT ALL ON public.enrichment_docs TO service_role;
ALTER TABLE public.enrichment_docs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "enr read own or admin" ON public.enrichment_docs FOR SELECT TO authenticated USING (created_by = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "enr insert own" ON public.enrichment_docs FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND length(trim(description)) > 0 AND cardinality(students) > 0);
CREATE POLICY "enr admin delete" ON public.enrichment_docs FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));