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
 IF _id IS NULL THEN INSERT INTO result_analyses SELECT next.*; ELSE UPDATE result_analyses SET title=next.title,subject=next.subject,grade=next.grade,section=next.section,exam_type=next.exam_type,max_score=next.max_score,thresholds=next.thresholds,students=next.students,wizard=next.wizard WHERE id=next.id; END IF;
 IF coalesce(next.wizard->'set'->>'count','1')='1' AND student_directory_class(next.grade) ~ '^[1-6]:[1-9][0-9]*$' THEN RETURN jsonb_build_object('id',next.id,'ids',jsonb_build_array(next.id),'changed',true,'unresolved',0); END IF;
 r:=result_distribute_one(next.id); RETURN r||jsonb_build_object('id',next.id); END $fn$;

CREATE TABLE public.result_analysis_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 analysis_id uuid NOT NULL REFERENCES public.result_analyses(id) ON DELETE CASCADE,
 saved_at timestamptz NOT NULL,
 title text NOT NULL,
 payload jsonb NOT NULL,
 created_by uuid NOT NULL
);
CREATE INDEX result_analysis_history_analysis_idx ON public.result_analysis_history(analysis_id);
GRANT SELECT ON public.result_analysis_history TO authenticated;
GRANT ALL ON public.result_analysis_history TO service_role;
ALTER TABLE public.result_analysis_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read accessible result history" ON public.result_analysis_history FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.result_analyses a WHERE a.id=analysis_id AND (has_role(auth.uid(),'admin') OR a.created_by=auth.uid() OR a.teacher_ids&&my_teacher_ids()))
);
CREATE OR REPLACE FUNCTION public.save_result_revision(_id uuid, _expected timestamptz, _row jsonb, _previous jsonb DEFAULT '[]', _choice text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old public.result_analyses%ROWTYPE; found_ids uuid[]; proposed_ids uuid[]; class_key text; scope_key text; result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'يلزم تسجيل الدخول'; END IF;
 IF _id IS NOT NULL THEN RETURN save_distributed_result(_id,_expected,_row); END IF;
 class_key:=student_directory_class(_row->>'grade');
 IF class_key !~ '^[1-6]:[1-9][0-9]*$' OR coalesce(_row->'wizard'->'set'->>'count','1')<>'1' THEN RETURN save_distributed_result(NULL,NULL,_row); END IF;
 scope_key:=concat_ws('|',class_key,result_subject_key(_row->>'subject'),_row->'wizard'->'info'->>'year',_row->'wizard'->'info'->>'term',_row->'wizard'->'info'->>'period');
 PERFORM pg_advisory_xact_lock(hashtextextended(scope_key,0));
 IF NOT has_role(auth.uid(),'admin') AND NOT result_class_teacher_ids(_row->>'subject',_row->>'grade')&&my_teacher_ids() THEN RAISE EXCEPTION 'هذا الفصل غير مسند لك'; END IF;
 SELECT array_agg(a.id ORDER BY a.id) INTO found_ids FROM result_analyses a
 WHERE student_directory_class(a.grade)=class_key AND result_subject_key(a.subject)=result_subject_key(_row->>'subject')
 AND a.wizard->'info'->>'year'=_row->'wizard'->'info'->>'year' AND a.wizard->'info'->>'term'=_row->'wizard'->'info'->>'term'
 AND a.wizard->'info'->>'period'=_row->'wizard'->'info'->>'period' AND NOT coalesce((a.wizard->>'distributionEmpty')::boolean,false);
 IF found_ids IS NULL THEN RETURN save_distributed_result(NULL,NULL,_row); END IF;
 SELECT array_agg((v->>'id')::uuid ORDER BY (v->>'id')::uuid) INTO proposed_ids FROM jsonb_array_elements(_previous) v;
 IF _choice NOT IN('keep','delete') OR _choice IS NULL OR proposed_ids IS DISTINCT FROM found_ids THEN RAISE EXCEPTION 'يوجد تحليل سابق؛ اختر حذف السابق أو حفظه مؤرخًا ثم أعد الحفظ'; END IF;
 IF cardinality(found_ids)<>1 THEN RAISE EXCEPTION 'يوجد أكثر من تحليل سابق؛ راجع السجل قبل الاستبدال'; END IF;
 SELECT * INTO old FROM result_analyses WHERE id=found_ids[1] FOR UPDATE;
 IF NOT(has_role(auth.uid(),'admin') OR old.created_by=auth.uid() OR old.teacher_ids&&my_teacher_ids()) THEN RAISE EXCEPTION 'لا تملك صلاحية استبدال هذا التحليل'; END IF;
 IF old.updated_at IS DISTINCT FROM (_previous->0->>'updated_at')::timestamptz THEN RAISE EXCEPTION 'تغير التحليل السابق؛ حدّث الصفحة قبل الحفظ'; END IF;
 IF _choice='keep' THEN
 INSERT INTO result_analysis_history(analysis_id,saved_at,title,payload,created_by)
 VALUES(old.id,coalesce(old.updated_at,old.created_at),old.title||' — نسخة سابقة بتاريخ '||to_char(coalesce(old.updated_at,old.created_at) AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD HH24:MI'),
 jsonb_build_object('analysis',to_jsonb(old),'approvals',coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM remedial_plan_approvals p WHERE p.analysis_id=old.id),'[]'),'parent_approvals',coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM parent_card_approvals p WHERE p.analysis_id=old.id),'[]')),auth.uid());
 END IF;
 result:=save_distributed_result(old.id,old.updated_at,_row);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.save_result_revision(uuid,timestamptz,jsonb,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_result_revision(uuid,timestamptz,jsonb,jsonb,text) TO authenticated;
