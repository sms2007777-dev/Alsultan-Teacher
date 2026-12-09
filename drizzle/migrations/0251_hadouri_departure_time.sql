ALTER TABLE public.attendance_import_entries ADD COLUMN departure_time text, ADD COLUMN departure_date date;
ALTER TABLE public.attendance_import_entries ADD CONSTRAINT attendance_departure_valid CHECK ((departure_time IS NULL AND departure_date IS NULL) OR (departure_time IS NOT NULL AND departure_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND departure_date IS NOT NULL AND departure_date BETWEEN attendance_date AND attendance_date + 1 AND (departure_date > attendance_date OR arrival_time IS NULL OR departure_time >= arrival_time)));
DO $patch$
DECLARE def text; original text;
BEGIN
SELECT pg_get_functiondef('public.import_hadouri_day(date,jsonb,jsonb,text,text)'::regprocedure) INTO def;
original:=def;
def:=replace(def,'DECLARE s public.attendance_settings%ROWTYPE;', 'DECLARE departure text; departure_day date; s public.attendance_settings%ROWTYPE;');
def:=replace(def,'mins:=CASE WHEN status_value=', $code$departure:=NULLIF(r->>'departure_time','');
  departure_day:=NULLIF(r->>'departure_date','')::date;
  IF departure IS NULL AND departure_day IS NOT NULL THEN RAISE EXCEPTION 'تاريخ انصراف دون وقت'; END IF;
  IF departure IS NOT NULL THEN
   IF departure !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR departure_day IS NULL OR departure_day < _date OR departure_day > _date+1 THEN RAISE EXCEPTION 'وقت أو تاريخ الانصراف غير صالح؛ حدد يوم الحضور أو اليوم التالي'; END IF;
   IF departure_day=_date AND arrival IS NOT NULL AND departure<arrival THEN RAISE EXCEPTION 'الانصراف قبل الحضور؛ راجع تاريخ الانصراف دون تخمين اليوم التالي'; END IF;
  END IF;
  mins:=CASE WHEN status_value=$code$);
def:=replace(def, 'IF status_value=''present'' AND abs_count>0 THEN', $code$IF departure IS NOT NULL AND EXISTS(SELECT 1 FROM jsonb_array_elements(prior_rows) p WHERE p->>'departure_time' IS NOT NULL AND (p->>'departure_time' IS DISTINCT FROM departure OR p->>'departure_date' IS DISTINCT FROM departure_day::text)) THEN RAISE EXCEPTION 'تعارض مع انصراف محفوظ؛ السابق لن يتغير'; END IF;
  IF status_value='present' AND abs_count>0 THEN$code$);
def:=replace(def,'END LOOP;', $code$IF departure IS NOT NULL THEN
   UPDATE public.attendance_import_entries SET departure_time=departure,departure_date=departure_day WHERE attendance_date=_date AND ((NOT is_staff AND person_id=ANY(teacher_ids)) OR (is_staff AND person_id=ANY(staff_ids))) AND departure_time IS NULL;
  END IF;
 END LOOP;$code$);
IF def=original OR position('departure_day:=NULLIF' in def)=0 OR position('SET departure_time=departure' in def)=0 THEN RAISE EXCEPTION 'تعذر تحديث حفظ الانصراف بأمان'; END IF;
EXECUTE def;
END $patch$;