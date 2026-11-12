CREATE TABLE public.attendance_day_modes (work_date date PRIMARY KEY, mode text NOT NULL DEFAULT 'onsite' CHECK (mode IN ('onsite','remote')));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_day_modes TO authenticated;
GRANT ALL ON public.attendance_day_modes TO service_role;
ALTER TABLE public.attendance_day_modes ENABLE ROW LEVEL SECURITY;
CREATE POLICY attendance_mode_read ON public.attendance_day_modes FOR SELECT TO authenticated USING (true);
CREATE POLICY attendance_mode_admin_write ON public.attendance_day_modes FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.attendance_day_modes IS 'School-wide onsite/remote attendance mode per date; does not change recorded absence or lateness.';