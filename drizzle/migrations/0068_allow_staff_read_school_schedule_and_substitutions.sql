CREATE POLICY "Staff reads school schedule"
ON public.teacher_schedule
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'staff'));

CREATE POLICY "Staff reads school substitutions"
ON public.substitutions
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'staff'));

CREATE POLICY "Staff reads teacher directory"
ON public.teachers
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'staff'));