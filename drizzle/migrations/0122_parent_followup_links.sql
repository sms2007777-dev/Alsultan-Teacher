CREATE TABLE public.parent_followup_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 token_hash text NOT NULL UNIQUE,
 analysis_id uuid NOT NULL REFERENCES public.result_analyses(id) ON DELETE CASCADE,
 plan_id text NOT NULL,
 student_name text NOT NULL,
 created_by uuid NOT NULL,
 snapshot jsonb NOT NULL,
 approval_key text NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '30 days'),
 revoked_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE, DELETE ON public.parent_followup_links TO authenticated;
GRANT ALL ON public.parent_followup_links TO service_role;
ALTER TABLE public.parent_followup_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY parent_followup_link_owner ON public.parent_followup_links FOR SELECT TO authenticated USING (created_by=auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY parent_followup_link_revoke ON public.parent_followup_links FOR UPDATE TO authenticated USING (created_by=auth.uid() OR public.has_role(auth.uid(),'admin')) WITH CHECK (created_by=auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY parent_followup_link_delete ON public.parent_followup_links FOR DELETE TO authenticated USING (created_by=auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE INDEX parent_followup_links_context ON public.parent_followup_links(analysis_id,plan_id);
COMMENT ON TABLE public.parent_followup_links IS 'Private signed individual snapshots; public access only through server token verification, expires or revokes.';