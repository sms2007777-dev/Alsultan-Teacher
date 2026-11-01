REVOKE UPDATE ON public.parent_followup_links FROM authenticated;
GRANT UPDATE (revoked_at) ON public.parent_followup_links TO authenticated;