ALTER POLICY "read sup settings" ON public.supervision_settings USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "eval roles read" ON public.eval_roles USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "Signed in reads custom committees" ON public.custom_committees USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "read supervision" ON public.recess_supervision USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "duty_reports read" ON public.duty_reports USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "duty_roster read" ON public.duty_roster USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "exec types read" ON public.execution_report_types USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff') OR created_by=auth.uid());
ALTER POLICY "signed in read results defaults" ON public.results_defaults USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher'));
ALTER POLICY "Signed in reads work settings" ON public.teacher_work_settings USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher'));
ALTER POLICY "authenticated read remedial options" ON public.remedial_options USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher'));
ALTER POLICY "duty_swaps read" ON public.duty_swaps USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "eval nodes read" ON public.eval_nodes USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "perf_templates read" ON public.perf_templates USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "Signed in reads pd plan" ON public.pd_plan_items USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "school-reports shared read" ON storage.objects USING (
 bucket_id='school-reports'
 AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'))
 AND EXISTS (
 SELECT 1 FROM public.school_reports r
 WHERE r.shared AND r.status='approved'
 AND r.owner_id::text = (storage.foldername(storage.objects.name))[1]
 AND EXISTS (
 SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.galleries)='array' THEN r.galleries ELSE '[]'::jsonb END) g
 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(g->'items')='array' THEN g->'items' ELSE '[]'::jsonb END) item
 WHERE item->>'path'=storage.objects.name
 )
 )
);