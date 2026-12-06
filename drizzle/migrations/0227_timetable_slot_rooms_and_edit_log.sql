ALTER TABLE public.tt_timetable_slots
  ADD COLUMN room_id uuid NULL REFERENCES public.tt_rooms(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.tt_timetable_slots.room_id IS 'Optional per-slot room override; null uses the lesson card or subject room.';

CREATE TABLE public.tt_timetable_edit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year_id uuid NOT NULL REFERENCES public.tt_academic_years(id) ON DELETE CASCADE,
  user_id uuid NULL,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.tt_timetable_edit_logs TO authenticated;
GRANT ALL ON public.tt_timetable_edit_logs TO service_role;

ALTER TABLE public.tt_timetable_edit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admins read timetable edit logs"
ON public.tt_timetable_edit_logs FOR SELECT TO authenticated
USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE POLICY "admins insert timetable edit logs"
ON public.tt_timetable_edit_logs FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE INDEX tt_timetable_edit_logs_year_created_idx
ON public.tt_timetable_edit_logs (year_id, created_at DESC);