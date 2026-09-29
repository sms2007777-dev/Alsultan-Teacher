-- إغلاق تسجيل الغياب والتأخر الذاتي للمعلم: يبقى العرض فقط، والتسجيل للمسؤول
DROP POLICY IF EXISTS "Teacher records own absence" ON public.teacher_absences;
DROP POLICY IF EXISTS "Teacher records own lateness" ON public.teacher_lateness;