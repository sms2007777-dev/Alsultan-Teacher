CREATE TABLE public.principal_weekly_reports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),week_start date NOT NULL UNIQUE,week_end date NOT NULL,data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),CHECK(extract(dow FROM week_start)=0 AND week_end=week_start+4));
GRANT SELECT ON public.principal_weekly_reports TO authenticated;
GRANT ALL ON public.principal_weekly_reports TO service_role;
ALTER TABLE public.principal_weekly_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY weekly_admin_read ON public.principal_weekly_reports FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE OR REPLACE FUNCTION public.build_principal_weekly_report(_start date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _end date:=_start+4; _id uuid; _attendance jsonb; _visits jsonb; _plans jsonb; _students jsonb;
BEGIN
 IF extract(dow FROM _start)<>0 OR _end>(now() AT TIME ZONE 'Asia/Riyadh')::date THEN RAISE EXCEPTION 'اختر أسبوعًا منتهيًا من الأحد إلى الخميس'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('weekly-'||_start::text));
 SELECT id INTO _id FROM principal_weekly_reports WHERE week_start=_start;
 IF _id IS NOT NULL THEN RETURN _id; END IF;
 SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO _attendance FROM (
 SELECT jsonb_build_object('date',a.absence_date,'name',t.full_name,'kind',CASE WHEN a.leave_uploaded THEN 'leave' WHEN a.excused AND a.excuse_note='دورة تدريبية' THEN 'training' ELSE 'absence' END,'detail',CASE WHEN a.leave_uploaded THEN 'إجازة' WHEN a.excused AND a.excuse_note='دورة تدريبية' THEN 'دورة تدريبية' WHEN a.excused THEN 'غياب بعذر' ELSE 'غياب بدون عذر' END) x FROM teacher_absences a JOIN teachers t ON t.id=a.teacher_id WHERE a.absence_date BETWEEN _start AND _end
 UNION ALL SELECT jsonb_build_object('date',a.absence_date,'name',s.full_name,'kind',CASE WHEN a.leave_uploaded THEN 'leave' WHEN a.excused AND a.excuse_note='دورة تدريبية' THEN 'training' ELSE 'absence' END,'detail',CASE WHEN a.leave_uploaded THEN 'إجازة' WHEN a.excused AND a.excuse_note='دورة تدريبية' THEN 'دورة تدريبية' WHEN a.excused THEN 'غياب بعذر' ELSE 'غياب بدون عذر' END) FROM staff_absences a JOIN staff s ON s.id=a.teacher_id WHERE a.absence_date BETWEEN _start AND _end
 UNION ALL SELECT jsonb_build_object('date',l.late_date,'name',t.full_name,'kind','lateness','subkind',l.kind,'minutes',l.minutes,'detail',CASE WHEN l.excused THEN 'بعذر' ELSE 'بدون عذر' END) FROM teacher_lateness l JOIN teachers t ON t.id=l.teacher_id WHERE l.late_date BETWEEN _start AND _end
 UNION ALL SELECT jsonb_build_object('date',l.late_date,'name',s.full_name,'kind','lateness','subkind',l.kind,'minutes',l.minutes,'detail',CASE WHEN l.excused THEN 'بعذر' ELSE 'بدون عذر' END) FROM staff_lateness l JOIN staff s ON s.id=l.teacher_id WHERE l.late_date BETWEEN _start AND _end
 UNION ALL SELECT jsonb_build_object('date',a.absence_date,'name',t.full_name,'kind','substitution','period',ts.period,'detail',ts.grade||' '||ts.section||' — '||ts.subject,'substitute',(SELECT coalesce(tt.full_name,st.full_name) FROM substitutions sb LEFT JOIN teachers tt ON tt.id=sb.substitute_teacher_id LEFT JOIN staff st ON st.id=sb.substitute_staff_id WHERE sb.sub_date=a.absence_date AND sb.absent_teacher_id=ts.teacher_id AND sb.period=ts.period LIMIT 1)) FROM teacher_absences a JOIN teachers t ON t.id=a.teacher_id JOIN teacher_schedule ts ON ts.teacher_id=a.teacher_id AND ts.day=extract(dow FROM a.absence_date) WHERE a.absence_date BETWEEN _start AND _end AND NOT EXISTS(SELECT 1 FROM substitution_exclusions e WHERE e.absent_teacher_id=a.teacher_id AND e.exclusion_date=a.absence_date AND e.period=ts.period)
 ) q;
 SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO _visits FROM (
 SELECT jsonb_build_object('date',v.visit_date,'name',t.full_name,'kind','visit','teacher_id',t.id,'detail',v.subject||' — '||v.grade||' '||v.section) x FROM class_visits v JOIN teachers t ON t.id=v.teacher_id WHERE v.visit_date BETWEEN _start AND _end
 UNION ALL SELECT jsonb_build_object('date',(r.approved_at AT TIME ZONE 'Asia/Riyadh')::date,'name',t.full_name,'kind','review','detail','تقييم أداء معتمد — '||r.academic_year||' — '||r.period) FROM teacher_performance_reviews r JOIN teachers t ON t.id=r.teacher_id WHERE r.status='approved' AND (r.approved_at AT TIME ZONE 'Asia/Riyadh')::date BETWEEN _start AND _end
 UNION ALL SELECT jsonb_build_object('date',n.note_date,'name',t.full_name,'kind','action','due',n.due_date,'detail',coalesce(nullif(n.title,''),n.details)) FROM teacher_performance_notes n JOIN teachers t ON t.id=n.teacher_id WHERE n.kind IN ('action','plan') AND n.status='open' AND n.note_date<=_end
 ) q;
 SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO _plans FROM (
 SELECT jsonb_build_object('date',i->>'due','name',p.title,'kind',CASE WHEN i->>'status'='done' THEN 'plan_done' ELSE 'plan_overdue' END,'detail',i->>'text') x FROM school_plans p CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.items)='array' THEN p.items ELSE '[]'::jsonb END) i WHERE (i->>'status'='done' AND i->>'done_on' BETWEEN _start::text AND _end::text) OR (coalesce(i->>'status','')<>'done' AND i->>'due'~'^\d{4}-\d{2}-\d{2}$' AND i->>'due'<_end::text)
 UNION ALL SELECT jsonb_build_object('date',c.circular_date,'name',c.title,'kind','circular','total',(SELECT count(*) FROM circular_recipients cr WHERE cr.circular_id=c.id),'signed',(SELECT count(*) FROM circular_recipients cr WHERE cr.circular_id=c.id AND EXISTS(SELECT 1 FROM circular_events e WHERE e.circular_id=c.id AND e.user_id=cr.user_id AND e.event='signed' AND (e.created_at AT TIME ZONE 'Asia/Riyadh')::date<=_end)),'detail','تعميم أو خطاب الأسبوع') FROM circulars c WHERE c.circular_date BETWEEN _start AND _end
 ) q;
 SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO _students FROM (
 SELECT jsonb_build_object('date',coalesce(r.exam_date,(r.created_at AT TIME ZONE 'Asia/Riyadh')::date),'name',r.title,'kind','result','detail',r.subject||' — '||r.grade||' '||r.section) x FROM result_analyses r WHERE coalesce(r.exam_date,(r.created_at AT TIME ZONE 'Asia/Riyadh')::date) BETWEEN _start AND _end
 UNION ALL SELECT jsonb_build_object('date',null,'name',r.title,'kind','student_plan','detail',r.subject||' — '||coalesce(p->>'title','خطة طالب')||' — '||coalesce(p->>'type','')||' — '||coalesce(p->>'status','غير محدد')) FROM result_analyses r CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r.wizard->'plans')='array' THEN r.wizard->'plans' ELSE '[]'::jsonb END) p WHERE (r.created_at AT TIME ZONE 'Asia/Riyadh')::date<=_end
 UNION ALL SELECT jsonb_build_object('date',r.plan_date,'name',r.student_name,'kind','individual_plan','detail',r.subject||' — خطة فردية مستقلة') FROM remedial_plans r WHERE (r.created_at AT TIME ZONE 'Asia/Riyadh')::date BETWEEN _start AND _end
 UNION ALL SELECT jsonb_build_object('date',(r.created_at AT TIME ZONE 'Asia/Riyadh')::date,'name',r.title,'kind','session_need','detail','حصر احتياج حصص') FROM result_session_needs r WHERE (r.created_at AT TIME ZONE 'Asia/Riyadh')::date BETWEEN _start AND _end
 ) q;
 INSERT INTO principal_weekly_reports(week_start,week_end,data) VALUES(_start,_end,jsonb_build_object('attendance',_attendance,'performance',_visits,'plans',_plans,'students',_students,'note','الأعداد من السجلات المتاحة وقت الحفظ؛ المفتوح والمتأخر وخطط الطلاب المرتبطة بالنتائج رصيد قائم عند الحفظ وليست كلها أعمالًا جديدة. عدم وجود سجل لا يثبت عدم التنفيذ.')) RETURNING id INTO _id;
 RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.build_principal_weekly_report(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.build_principal_weekly_report(date) TO service_role;
CREATE OR REPLACE FUNCTION public.create_principal_weekly_report(_start date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'غير مصرح'; END IF; RETURN public.build_principal_weekly_report(_start); END $$;
REVOKE ALL ON FUNCTION public.create_principal_weekly_report(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_principal_weekly_report(date) TO authenticated;
COMMENT ON TABLE public.principal_weekly_reports IS 'Immutable Sunday-Thursday snapshots, admin read only, weekly SQL scheduling; regeneration never overwrites saved reports.';