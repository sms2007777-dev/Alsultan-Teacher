CREATE POLICY "Teacher reads own absences" ON public.teacher_absences FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = teacher_absences.teacher_id AND t.user_id = auth.uid()));
CREATE POLICY "Teacher records own absence" ON public.teacher_absences FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = teacher_absences.teacher_id AND t.user_id = auth.uid()));
CREATE POLICY "Teacher reads own lateness" ON public.teacher_lateness FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = teacher_lateness.teacher_id AND t.user_id = auth.uid()));
CREATE POLICY "Teacher records own lateness" ON public.teacher_lateness FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.teachers t WHERE t.id = teacher_lateness.teacher_id AND t.user_id = auth.uid()));