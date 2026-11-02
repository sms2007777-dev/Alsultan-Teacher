CREATE TABLE public.staff_volunteering (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
 academic_year text NOT NULL DEFAULT '1448هـ',
 activity_name text NOT NULL DEFAULT '',
 organization text NOT NULL DEFAULT '',
 activity_date date,
 hours numeric(10,2) NOT NULL CHECK (hours > 0),
 notes text NOT NULL DEFAULT '',
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_volunteering TO authenticated;
GRANT ALL ON public.staff_volunteering TO service_role;
ALTER TABLE public.staff_volunteering ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_volunteering_admin ON public.staff_volunteering FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE INDEX staff_volunteering_year ON public.staff_volunteering(academic_year, teacher_id);