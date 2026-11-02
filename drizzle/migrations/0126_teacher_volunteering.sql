CREATE TABLE public.teacher_volunteering (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id),
 academic_year text NOT NULL DEFAULT '1448هـ',
 activity_name text NOT NULL DEFAULT '',
 organization text NOT NULL DEFAULT '',
 activity_date date,
 hours numeric(10,2) NOT NULL CHECK (hours > 0),
 notes text NOT NULL DEFAULT '',
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_volunteering TO authenticated;
GRANT ALL ON public.teacher_volunteering TO service_role;
ALTER TABLE public.teacher_volunteering ENABLE ROW LEVEL SECURITY;
CREATE POLICY volunteering_admin ON public.teacher_volunteering FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE INDEX teacher_volunteering_year_teacher ON public.teacher_volunteering(academic_year, teacher_id);