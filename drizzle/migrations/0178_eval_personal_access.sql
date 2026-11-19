CREATE OR REPLACE FUNCTION public.eval_is_reviewer()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT public.has_role(auth.uid(), 'admin'); $$;
ALTER POLICY "eval asg read" ON public.eval_assignees USING (public.has_role(auth.uid(),'admin') OR (user_id=auth.uid() AND req_id=ANY(public.eval_my_req_ids())));
ALTER POLICY "eval req read" ON public.eval_requirements USING (public.has_role(auth.uid(),'admin') OR id=ANY(public.eval_my_req_ids()));
ALTER POLICY "eval members read" ON public.eval_role_members USING (public.has_role(auth.uid(),'admin') OR user_id=auth.uid());
ALTER POLICY "eval ev read" ON public.eval_evidence USING (public.has_role(auth.uid(),'admin') OR (user_id=auth.uid() AND req_id=ANY(public.eval_my_req_ids())));
ALTER POLICY "eval ev update" ON public.eval_evidence USING (public.has_role(auth.uid(),'admin') OR (user_id=auth.uid() AND req_id=ANY(public.eval_my_req_ids()))) WITH CHECK (public.has_role(auth.uid(),'admin') OR (user_id=auth.uid() AND req_id=ANY(public.eval_my_req_ids())));
ALTER POLICY "eval events read" ON public.eval_events USING (public.has_role(auth.uid(),'admin') OR (actor_id=auth.uid() AND req_id=ANY(public.eval_my_req_ids())));
ALTER POLICY "eval files read" ON storage.objects USING (bucket_id='external-eval' AND (public.has_role(auth.uid(),'admin') OR ((storage.foldername(name))[2]=auth.uid()::text AND (storage.foldername(name))[1]=ANY(SELECT x::text FROM unnest(public.eval_my_req_ids()) x))));
COMMENT ON COLUMN public.eval_roles.can_review IS 'DEPRECATED: role membership does not grant global review access; eval_is_reviewer verifies administration only.';