ALTER TABLE public.eval_settings
  ADD COLUMN weekly_reminder boolean NOT NULL DEFAULT true,
  ADD COLUMN weekly_reminder_last timestamptz;

CREATE OR REPLACE FUNCTION public.eval_reminder_day_off(_d date) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT COALESCE(NULLIF(x->>'label',''),'إجازة') FROM public.school_calendar c, jsonb_array_elements(c.holidays) x
      WHERE c.id = 1 AND NULLIF(x->>'start','') IS NOT NULL
        AND _d BETWEEN (x->>'start')::date AND COALESCE(NULLIF(x->>'end','')::date, (x->>'start')::date + 6) LIMIT 1),
    CASE WHEN extract(dow FROM _d) IN (5,6) THEN 'عطلة نهاية الأسبوع' END)
$$;

CREATE OR REPLACE FUNCTION public.eval_weekly_digest(_today date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH since AS (SELECT ((_today - 7)::timestamp AT TIME ZONE 'Asia/Riyadh') AS t),
  active AS (SELECT r.* FROM public.eval_requirements r WHERE NOT r.archived),
  cov AS (SELECT e.req_id, min(e.created_at) first_at FROM public.eval_evidence e JOIN active r ON r.id = e.req_id WHERE NOT e.superseded GROUP BY e.req_id),
  alloc AS (SELECT a.user_id, a.req_id, max(a.name) name FROM public.eval_assignees a JOIN active r ON r.id = a.req_id GROUP BY a.user_id, a.req_id),
  per AS (
    SELECT a.user_id, max(a.name) name, count(*) assigned,
      count(*) FILTER (WHERE r.status <> 'completed' AND c.req_id IS NULL) uncovered,
      count(*) FILTER (WHERE r.status NOT IN ('completed','submitted') AND r.due_date BETWEEN _today AND _today + 7) soon,
      count(*) FILTER (WHERE r.status NOT IN ('completed','submitted') AND r.due_date < _today) overdue
    FROM alloc a JOIN active r ON r.id = a.req_id LEFT JOIN cov c ON c.req_id = r.id GROUP BY a.user_id),
  moves AS (
    SELECT split_part(e.note, ' ← ', 2) to_status, e.req_id FROM public.eval_events e JOIN active r ON r.id = e.req_id, since
    WHERE e.action = 'تغيير الحالة' AND e.created_at >= since.t)
  SELECT jsonb_build_object(
    'reminders', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', p.name, 'uncovered', p.uncovered, 'soon', p.soon, 'overdue', p.overdue) ORDER BY p.name)
        FROM per p WHERE p.uncovered > 0 OR p.soon > 0 OR p.overdue > 0), '[]'::jsonb),
    'summary', jsonb_build_object(
      'from', _today - 7, 'to', _today,
      'done', jsonb_build_object(
        'files', (SELECT count(DISTINCT e.path) FROM public.eval_evidence e JOIN active r ON r.id = e.req_id, since WHERE NOT e.superseded AND e.created_at >= since.t),
        'covered', (SELECT count(*) FROM cov, since WHERE cov.first_at >= since.t),
        'submitted', (SELECT count(DISTINCT req_id) FROM moves WHERE to_status = 'submitted'),
        'approved', (SELECT count(DISTINCT req_id) FROM moves WHERE to_status = 'completed'),
        'returned', (SELECT count(DISTINCT req_id) FROM moves WHERE to_status = 'needs_completion')),
      'no_upload', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', p.name, 'uncovered', p.uncovered, 'assigned', p.assigned) ORDER BY p.uncovered DESC, p.name)
        FROM per p WHERE p.uncovered > 0), '[]'::jsonb),
      'pending', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title) ORDER BY r.due_date NULLS LAST, r.title) FROM active r WHERE r.status = 'submitted'), '[]'::jsonb),
      'overdue', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'due_date', r.due_date) ORDER BY r.due_date, r.title) FROM active r WHERE r.status <> 'completed' AND r.due_date < _today), '[]'::jsonb)))
$$;

CREATE OR REPLACE FUNCTION public.eval_weekly_reminder() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Riyadh')::date; d jsonb; s jsonb; off text; n int := 0; m int := 0;
BEGIN
  IF NOT coalesce((SELECT weekly_reminder FROM public.eval_settings WHERE id), false) THEN
    RETURN jsonb_build_object('sent', false, 'reason', 'disabled');
  END IF;
  off := public.eval_reminder_day_off(today);
  IF off IS NOT NULL THEN RETURN jsonb_build_object('sent', false, 'reason', 'holiday', 'label', off); END IF;
  d := public.eval_weekly_digest(today); s := d->'summary';
  INSERT INTO public.eval_notifications(user_id, title, body, dedupe)
  SELECT (x->>'user_id')::uuid, 'تذكير أسبوعي بمتطلبات التقويم الخارجي',
    'لديك: ' || concat_ws('، ',
      CASE WHEN (x->>'uncovered')::int > 0 THEN (x->>'uncovered') || ' بلا شواهد' END,
      CASE WHEN (x->>'soon')::int > 0 THEN (x->>'soon') || ' قريبة الموعد' END,
      CASE WHEN (x->>'overdue')::int > 0 THEN (x->>'overdue') || ' متأخرة' END) || '. افتح «متطلباتي» لرفع الشواهد.',
    'weekly:' || (x->>'user_id') || ':' || today::text
  FROM jsonb_array_elements(d->'reminders') x
  ON CONFLICT (dedupe) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO public.eval_notifications(user_id, title, body, dedupe)
  SELECT ur.user_id, 'الملخص الأسبوعي للتقويم الخارجي',
    'أُنجز هذا الأسبوع: ' || (s->'done'->>'files') || ' ملف، ' || (s->'done'->>'submitted') || ' أُرسل للمراجعة، ' || (s->'done'->>'approved') || ' اعتُمد. '
    || 'لم يرفع: ' || jsonb_array_length(s->'no_upload') || ' موظف. بانتظار الاعتماد: ' || jsonb_array_length(s->'pending') || '. المتأخر: ' || jsonb_array_length(s->'overdue') || '.',
    'weekly-summary:' || ur.user_id::text || ':' || today::text
  FROM (SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin') ur
  ON CONFLICT (dedupe) DO NOTHING;
  GET DIAGNOSTICS m = ROW_COUNT;
  UPDATE public.eval_settings SET weekly_reminder_last = now() WHERE id;
  RETURN jsonb_build_object('sent', true, 'reminders', n, 'summaries', m);
END $$;

CREATE OR REPLACE FUNCTION public.eval_weekly_summary() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Riyadh')::date; d jsonb; next_run date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'غير مصرح' USING ERRCODE = '42501'; END IF;
  d := public.eval_weekly_digest(today);
  next_run := today + ((7 - extract(dow FROM today)::int) % 7);
  IF next_run = today AND (now() AT TIME ZONE 'Asia/Riyadh')::time > time '07:01' THEN next_run := today + 7; END IF;
  RETURN jsonb_build_object(
    'enabled', coalesce((SELECT weekly_reminder FROM public.eval_settings WHERE id), false),
    'last_sent', (SELECT weekly_reminder_last FROM public.eval_settings WHERE id),
    'next_run', next_run,
    'next_off', public.eval_reminder_day_off(next_run),
    'recipients', jsonb_array_length(d->'reminders'),
    'summary', d->'summary');
END $$;

REVOKE ALL ON FUNCTION public.eval_reminder_day_off(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.eval_weekly_digest(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.eval_weekly_reminder() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.eval_weekly_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eval_reminder_day_off(date), public.eval_weekly_digest(date), public.eval_weekly_reminder() TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.eval_weekly_summary() TO authenticated, service_role;