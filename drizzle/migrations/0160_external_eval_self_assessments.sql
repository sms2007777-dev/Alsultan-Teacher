CREATE TABLE public.eval_self_assessments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL DEFAULT auth.uid(),
 title text NOT NULL DEFAULT 'التقويم الذاتي للمدرسة',
 academic_year text NOT NULL DEFAULT '1448هـ',
 period text NOT NULL DEFAULT 'الفصل الدراسي الأول',
 data jsonb NOT NULL DEFAULT '{"items":[]}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT eval_self_data_object CHECK (jsonb_typeof(data) = 'object' AND jsonb_typeof(data->'items') = 'array')
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.eval_self_assessments TO authenticated;
GRANT ALL ON public.eval_self_assessments TO service_role;
ALTER TABLE public.eval_self_assessments ENABLE ROW LEVEL SECURITY;
CREATE POLICY eval_self_owner_only ON public.eval_self_assessments FOR ALL TO authenticated USING (owner_id = auth.uid() AND public.eval_can_approve()) WITH CHECK (owner_id = auth.uid() AND public.eval_can_approve());
CREATE TRIGGER eval_self_updated BEFORE UPDATE ON public.eval_self_assessments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX eval_self_owner_created ON public.eval_self_assessments(owner_id,created_at DESC);
COMMENT ON TABLE public.eval_self_assessments IS 'Independent owner-only self-evaluation snapshots using existing evaluation nodes and evidence references; never changes external approvals.';