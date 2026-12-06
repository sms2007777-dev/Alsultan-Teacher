DO $migration$
DECLARE def text;
BEGIN
  SELECT pg_get_functiondef('public.daily_followup_overview(date)'::regprocedure) INTO def;
  def := replace(def, 'WHERE a.absence_date = _date) q)', 'WHERE a.absence_date = _date AND NOT (a.excused IS TRUE AND coalesce(a.excuse_note, '''') = ''دورة تدريبية'')) q)');
  def := replace(def, 'WHERE a.absence_date = _date' || chr(10) || '        UNION ALL', 'WHERE a.absence_date = _date AND NOT (a.excused IS TRUE AND coalesce(a.excuse_note, '''') = ''دورة تدريبية'')' || chr(10) || '        UNION ALL');
  EXECUTE def;
  SELECT pg_get_functiondef('public.build_principal_weekly_report(date)'::regprocedure) INTO def;
  def := replace(def, 'CASE WHEN a.leave_uploaded THEN ''leave'' WHEN a.excused AND a.excuse_note=''دورة تدريبية'' THEN ''training''', 'CASE WHEN a.excused AND a.excuse_note=''دورة تدريبية'' THEN ''training'' WHEN a.leave_uploaded THEN ''leave''');
  def := replace(def, 'CASE WHEN a.leave_uploaded THEN ''إجازة'' WHEN a.excused AND a.excuse_note=''دورة تدريبية'' THEN ''دورة تدريبية''', 'CASE WHEN a.excused AND a.excuse_note=''دورة تدريبية'' THEN ''حاضر — دورة تدريبية'' WHEN a.leave_uploaded THEN ''إجازة''');
  EXECUTE def;
  SELECT pg_get_functiondef('public.validate_absence_deduction()'::regprocedure) INTO def;
  def := replace(def, 'WHERE teacher_id=NEW.person_id AND absence_date=d)', 'WHERE teacher_id=NEW.person_id AND absence_date=d AND NOT (excused IS TRUE AND coalesce(excuse_note, '''')=''دورة تدريبية''))');
  EXECUTE def;
END
$migration$;