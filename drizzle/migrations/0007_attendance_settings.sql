CREATE TABLE public.attendance_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  active_season text NOT NULL DEFAULT 'winter' CHECK (active_season IN ('summer','winter')),
  summer_start text NOT NULL DEFAULT '06:30',
  summer_end text NOT NULL DEFAULT '12:30',
  winter_start text NOT NULL DEFAULT '07:00',
  winter_end text NOT NULL DEFAULT '13:00',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.attendance_settings TO authenticated;
GRANT ALL ON public.attendance_settings TO service_role;
ALTER TABLE public.attendance_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage attendance settings" ON public.attendance_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
ALTER TABLE public.teacher_lateness ADD COLUMN event_time text, ADD COLUMN season text, ADD COLUMN shift_time text;