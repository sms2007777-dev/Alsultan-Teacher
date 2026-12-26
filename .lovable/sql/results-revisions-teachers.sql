CREATE OR REPLACE FUNCTION public.save_distributed_result(_id uuid, _expected timestamp with time zone, _row jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
 DECLARE a public.result_analyses%ROWTYPE; next public.result_analyses%ROWTYPE; r jsonb;
 BEGIN IF auth.uid() IS NULL THEN RAISE EXCEPTION 'يلزم تسجيل الدخول'; END IF;
 IF _id IS NULL THEN
 a.id:=gen_random_uuid(); a.created_by:=auth.uid(); a.created_at:=now(); a.updated_at:=now(); a.target_pct:=80; a.plan_title:=''; a.thresholds:='{"struggling":50,"low":70,"mid":90}'; a.students:='[]'; a.teacher_ids:='{}';
 ELSE SELECT * INTO a FROM result_analyses WHERE id=_id FOR UPDATE; IF NOT FOUND OR NOT(has_role(auth.uid(),'admin') OR a.created_by=auth.uid() OR a.teacher_ids&&my_teacher_ids()) THEN RAISE EXCEPTION 'لا تملك صلاحية هذا التحليل'; END IF;
 IF _expected IS NULL OR a.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير التحليل؛ حدّث الصفحة قبل الحفظ'; END IF;
 INSERT INTO result_distribution_backups(created_by,source_id,payload) VALUES(auth.uid(),a.id,jsonb_build_object('analysis',to_jsonb(a),'beforeEdit',true)); END IF;
 next:=jsonb_populate_record(a,_row-ARRAY['id','created_by','created_at','updated_at','teacher_ids']);
 IF length(coalesce(next.title,''))=0 OR jsonb_typeof(next.students)<>'array' OR next.wizard->'info'->>'period' NOT IN('p1','p2','final','other') THEN RAISE EXCEPTION 'تحقق من بيانات التحليل'; END IF;
 IF coalesce(next.wizard->'set'->>'count','1')='1' AND student_directory_class(next.grade) ~ '^[1-6]:[1-9][0-9]*$' THEN
 IF NOT has_role(auth.uid(),'admin') AND NOT result_class_teacher_ids(next.subject,next.grade)&&my_teacher_ids() THEN RAISE EXCEPTION 'هذا الفصل غير مسند لك'; END IF;
 IF _id IS NULL THEN
 PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|',student_directory_class(next.grade),result_subject_key(next.subject),next.wizard->'info'->>'year',next.wizard->'info'->>'term',next.wizard->'info'->>'period'),0));
 IF EXISTS(SELECT 1 FROM result_analyses saved_row WHERE student_directory_class(saved_row.grade)=student_directory_class(next.grade) AND result_subject_key(saved_row.subject)=result_subject_key(next.subject) AND saved_row.wizard->'info'->>'year'=next.wizard->'info'->>'year' AND saved_row.wizard->'info'->>'term'=next.wizard->'info'->>'term' AND saved_row.wizard->'info'->>'period'=next.wizard->'info'->>'period' AND NOT coalesce((saved_row.wizard->>'distributionEmpty')::boolean,false)) THEN RAISE EXCEPTION 'يوجد تحليل سابق؛ اختر حذف السابق أو حفظه مؤرخًا'; END IF;
 END IF;
 END IF;
 IF coalesce(next.wizard->'set'->>'count','1')='1' AND student_directory_class(next.grade) ~ '^[1-6]:[1-9][0-9]*$' THEN
 next.wizard:=jsonb_set(next.wizard,'{info}',coalesce(next.wizard->'info','{}')||jsonb_build_object('teacher',coalesce((SELECT string_agg(n,'، ' ORDER BY n) FROM (SELECT full_name n FROM teachers WHERE id=ANY(result_class_teacher_ids(next.subject,next.grade)) UNION SELECT btrim(v) n FROM regexp_split_to_table(coalesce(next.wizard->'info'->>'teacher',''),'[،,]') v WHERE btrim(v)<>'') names),'')));
 END IF;
 IF _id IS NULL THEN INSERT INTO result_analyses SELECT next.*; ELSE UPDATE result_analyses SET title=next.title,subject=next.subject,grade=next.grade,section=next.section,exam_type=next.exam_type,max_score=next.max_score,thresholds=next.thresholds,students=next.students,wizard=next.wizard WHERE id=next.id; END IF;
 IF coalesce(next.wizard->'set'->>'count','1')='1' AND student_directory_class(next.grade) ~ '^[1-6]:[1-9][0-9]*$' THEN RETURN jsonb_build_object('id',next.id,'ids',jsonb_build_array(next.id),'changed',true,'unresolved',0); END IF;
 r:=result_distribute_one(next.id); RETURN r||jsonb_build_object('id',next.id); END $fn$;


ALTER POLICY "Read accessible result history" ON public.result_analysis_history USING (
 EXISTS(SELECT 1 FROM public.result_analyses a WHERE a.id=analysis_id AND ((select has_role((select auth.uid()),'admin')) OR a.created_by=(select auth.uid()) OR a.teacher_ids&&(select my_teacher_ids())))
);
