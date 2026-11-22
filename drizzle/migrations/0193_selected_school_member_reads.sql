ALTER POLICY "calendar read" ON public.school_calendar USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "Signed in reads school profile" ON public.school_profile USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "library_read" ON public.educational_resources USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'));
ALTER POLICY "Authenticated read current calendar PDF" ON storage.objects USING (
 bucket_id='school-plans' AND name LIKE 'calendar/%'
 AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'))
 AND EXISTS(SELECT 1 FROM public.school_calendar c WHERE c.id=1 AND c.source_pdf_url='private:'||storage.objects.name)
);
ALTER POLICY "library_files_read" ON storage.objects USING (
 bucket_id='educational-library'
 AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'staff'))
 AND EXISTS(SELECT 1 FROM public.educational_resources r WHERE r.file_path=storage.objects.name)
);