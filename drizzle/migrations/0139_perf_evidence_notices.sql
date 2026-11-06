CREATE TABLE public.perf_evidence_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('delete','move')),
  category text NOT NULL,
  item_no text NOT NULL,
  to_item text,
  name text NOT NULL,
  mime text,
  seen boolean NOT NULL DEFAULT false,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.perf_evidence_notices TO authenticated;
GRANT UPDATE (seen) ON public.perf_evidence_notices TO authenticated;
GRANT ALL ON public.perf_evidence_notices TO service_role;
ALTER TABLE public.perf_evidence_notices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "notices admin all" ON public.perf_evidence_notices FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "notices owner read" ON public.perf_evidence_notices FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "notices owner seen" ON public.perf_evidence_notices FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX ON public.perf_evidence_notices (user_id, category);