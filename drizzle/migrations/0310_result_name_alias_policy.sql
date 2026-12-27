DROP POLICY result_alias_admin_read ON public.result_name_aliases;
CREATE POLICY result_alias_admin_read ON public.result_name_aliases FOR SELECT TO authenticated USING((SELECT public.has_role((SELECT auth.uid()),'admin')));
