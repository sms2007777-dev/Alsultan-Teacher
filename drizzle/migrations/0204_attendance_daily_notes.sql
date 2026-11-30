CREATE TABLE public.attendance_daily_notes (
 attendance_date date NOT NULL,
 person_id uuid NOT NULL,
 is_staff boolean NOT NULL,
 note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (attendance_date, person_id, is_staff)
);
GRANT SELECT ON public.attendance_daily_notes TO authenticated;
GRANT ALL ON public.attendance_daily_notes TO service_role;
ALTER TABLE public.attendance_daily_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY attendance_daily_notes_admin_read ON public.attendance_daily_notes FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE FUNCTION public.save_attendance_daily_note(_date date, _person_id uuid, _is_staff boolean, _note text, _expected text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _current text; _holiday text;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF;
 IF _date IS NULL OR _date > (now() AT TIME ZONE 'Asia/Riyadh')::date THEN RAISE EXCEPTION 'اختر يومًا سابقًا أو اليوم الحالي'; END IF;
 _holiday := public.school_day_off_label(_date);
 IF _holiday IS NOT NULL THEN RAISE EXCEPTION 'لا يمكن حفظ الملاحظات في يوم إجازة: %', _holiday; END IF;
 IF _note IS NULL OR char_length(_note) > 2000 THEN RAISE EXCEPTION 'الملاحظة غير صالحة'; END IF;
 IF _is_staff THEN
  IF NOT EXISTS (SELECT 1 FROM public.staff WHERE id = _person_id AND is_active) THEN RAISE EXCEPTION 'المنسوب غير موجود'; END IF;
 ELSE
  IF NOT EXISTS (SELECT 1 FROM public.teachers WHERE id = _person_id) THEN RAISE EXCEPTION 'المنسوب غير موجود'; END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('attendance-note:' || _date::text || ':' || _person_id::text || ':' || _is_staff::text, 0));
 SELECT note INTO _current FROM public.attendance_daily_notes WHERE attendance_date = _date AND person_id = _person_id AND is_staff = _is_staff FOR UPDATE;
 IF COALESCE(_current, '') IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغيرت الملاحظة؛ حدّث السجل قبل تعديلها'; END IF;
 INSERT INTO public.attendance_daily_notes (attendance_date, person_id, is_staff, note) VALUES (_date, _person_id, _is_staff, btrim(_note))
 ON CONFLICT (attendance_date, person_id, is_staff) DO UPDATE SET note = EXCLUDED.note, updated_at = now();
 RETURN btrim(_note);
END $$;
REVOKE ALL ON FUNCTION public.save_attendance_daily_note(date, uuid, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_attendance_daily_note(date, uuid, boolean, text, text) TO authenticated, service_role;