CREATE TABLE public.temporary_assignments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 person_key text NOT NULL,
 person_name text NOT NULL,
 national_id text NOT NULL DEFAULT '',
 job_title text NOT NULL DEFAULT '',
 start_date date NOT NULL,
 end_date date NOT NULL,
 duration text NOT NULL DEFAULT '',
 body text NOT NULL DEFAULT '',
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT temporary_assignment_dates CHECK (end_date >= start_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.temporary_assignments TO authenticated;
GRANT ALL ON public.temporary_assignments TO service_role;
ALTER TABLE public.temporary_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY temporary_assignments_admin ON public.temporary_assignments FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER temporary_assignments_updated BEFORE UPDATE ON public.temporary_assignments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();