CREATE TABLE public.parent_card_approvals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 analysis_id uuid NOT NULL REFERENCES public.result_analyses(id) ON DELETE CASCADE,
 plan_id text NOT NULL,
 student_name text NOT NULL,
 teacher_user_id uuid NOT NULL,
 teacher_name text NOT NULL,
 signature text NOT NULL,
 snapshot_key text NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(analysis_id, plan_id, student_name)
);
GRANT SELECT ON public.parent_card_approvals TO authenticated;
GRANT ALL ON public.parent_card_approvals TO service_role;
ALTER TABLE public.parent_card_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY parent_card_approvals_read ON public.parent_card_approvals FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.result_analyses r WHERE r.id = analysis_id));
COMMENT ON TABLE public.parent_card_approvals IS 'Teacher approvals bind manual signature to a saved single-student card snapshot. Only role-verified server code writes approvals.';