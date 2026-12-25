CREATE OR REPLACE FUNCTION public.result_distribution_begin() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE batch uuid; payload jsonb; BEGIN IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'التوزيع متاح للمدير فقط'; END IF;
LOCK TABLE result_analyses IN SHARE ROW EXCLUSIVE MODE;
payload:=jsonb_build_object('analyses',(SELECT jsonb_agg(to_jsonb(a) ORDER BY created_at,id) FROM result_analyses a),'approvals',(SELECT jsonb_agg(to_jsonb(a)) FROM remedial_plan_approvals a),'parent_approvals',(SELECT jsonb_agg(to_jsonb(a)) FROM parent_card_approvals a),'parent_links',(SELECT jsonb_agg(to_jsonb(a)) FROM parent_followup_links a),'standalone_plans',(SELECT jsonb_agg(to_jsonb(a)) FROM remedial_plans a),'enrichment',(SELECT jsonb_agg(to_jsonb(a)) FROM enrichment_docs a),'contact_fingerprint',(SELECT md5(coalesce(string_agg(to_jsonb(c)::text,'|' ORDER BY c.id),'')) FROM communication_contacts c),'score_fingerprint',(SELECT md5(coalesce(string_agg(s::text,'|' ORDER BY s::text),'')) FROM result_analyses a CROSS JOIN LATERAL jsonb_array_elements(a.students) s));
INSERT INTO result_distribution_backups(created_by,payload) VALUES(auth.uid(),payload) RETURNING id INTO batch;
RETURN jsonb_build_object('backup',batch,'ids',(SELECT jsonb_agg(id ORDER BY created_at,id) FROM result_analyses WHERE jsonb_array_length(students)>0)); END $$;
REVOKE ALL ON FUNCTION public.result_distribution_begin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.result_distribution_begin() TO authenticated;
CREATE OR REPLACE FUNCTION public.result_distribution_step(_id uuid,_backup uuid,_overrides jsonb DEFAULT '[]') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v jsonb; expected timestamptz; BEGIN IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'التوزيع متاح للمدير فقط'; END IF;
IF NOT EXISTS(SELECT 1 FROM result_distribution_backups b CROSS JOIN LATERAL jsonb_array_elements(b.payload->'analyses') a WHERE b.id=_backup AND b.created_by=auth.uid() AND a->>'id'=_id::text) THEN RAISE EXCEPTION 'التحليل غير موجود في النسخة الاحتياطية'; END IF;
FOR v IN SELECT value FROM jsonb_array_elements(_overrides) LOOP
IF v->>'analysisId'<>_id::text OR NOT EXISTS(SELECT 1 FROM communication_contacts c JOIN result_analyses a ON a.id=_id WHERE c.id=(v->>'studentId')::uuid AND c.category='parent' AND split_part(student_directory_class(c.grade),':',1)=split_part(student_directory_class(a.grade),':',1)) THEN RAISE EXCEPTION 'الطالب المحدد خارج الصف'; END IF;
INSERT INTO result_distribution_overrides VALUES(_id,v->>'sourceName',(v->>'studentId')::uuid) ON CONFLICT(analysis_id,source_name) DO UPDATE SET student_id=EXCLUDED.student_id; END LOOP;
RETURN result_distribute_one(_id); END $$;
REVOKE ALL ON FUNCTION public.result_distribution_step(uuid,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.result_distribution_step(uuid,uuid,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.result_distribution_finish(_backup uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_column
DECLARE saved jsonb; a record; source uuid; dest uuid; fp jsonb; pf jsonb; new_pf jsonb; new_plans jsonb; before_approval jsonb; after_approval jsonb; BEGIN
IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'التوزيع متاح للمدير فقط'; END IF;
SELECT payload INTO saved FROM result_distribution_backups WHERE id=_backup AND created_by=auth.uid(); IF saved IS NULL THEN RAISE EXCEPTION 'النسخة الاحتياطية غير موجودة'; END IF;
LOCK TABLE result_analyses IN SHARE ROW EXCLUSIVE MODE;
 -- Relink previous-period and derived-final references to the same class, without changing scores or plan content.
 FOR a IN SELECT id,baseline_id,wizard FROM result_analyses LOOP
 IF a.baseline_id IS NOT NULL THEN SELECT child_id INTO dest FROM result_distribution_links WHERE source_id=a.baseline_id AND class_key=student_directory_class((SELECT grade FROM result_analyses WHERE id=a.id)); IF dest IS NOT NULL AND dest<>a.baseline_id THEN UPDATE result_analyses SET baseline_id=dest WHERE id=a.id; END IF; END IF;
 source:=NULL;
 IF a.wizard->'derived'->>'source' IS NOT NULL THEN
 SELECT (b.payload->'analysis'->'wizard'->'derived'->>'source')::uuid INTO source FROM result_distribution_backups b JOIN result_distribution_links l ON l.source_id=b.source_id WHERE l.child_id=a.id AND b.payload->'analysis'->'wizard'->'derived'->>'source' IS NOT NULL ORDER BY b.created_at LIMIT 1;
 IF source IS NULL THEN source:=(a.wizard->'derived'->>'source')::uuid; END IF;
 SELECT child_id INTO dest FROM result_distribution_links WHERE source_id=source AND class_key=student_directory_class((SELECT grade FROM result_analyses WHERE id=a.id));
 IF dest IS NOT NULL AND a.wizard->'derived'->>'source'<>dest::text THEN UPDATE result_analyses SET wizard=jsonb_set(wizard,'{derived,source}',to_jsonb(dest::text)) WHERE id=a.id; END IF; END IF;
 END LOOP;
 -- Preserve standalone plan data; only its class field follows one unique directory identity.
 UPDATE remedial_plans p SET grade=c.grade FROM communication_contacts c WHERE c.category='parent' AND array_to_string(result_name_parts(c.student_name),'')=array_to_string(result_name_parts(p.student_name),'') AND split_part(student_directory_class(c.grade),':',1)=split_part(student_directory_class(p.grade),':',1) AND (SELECT count(*) FROM communication_contacts x WHERE x.category='parent' AND array_to_string(result_name_parts(x.student_name),'')=array_to_string(result_name_parts(p.student_name),'') AND split_part(student_directory_class(x.grade),':',1)=split_part(student_directory_class(p.grade),':',1))=1 AND p.grade IS DISTINCT FROM c.grade;

IF saved->>'score_fingerprint' IS DISTINCT FROM (SELECT md5(coalesce(string_agg(s::text,'|' ORDER BY s::text),'')) FROM result_analyses a CROSS JOIN LATERAL jsonb_array_elements(a.students) s) THEN RAISE EXCEPTION 'لم تتطابق الدرجات مع النسخة الاحتياطية؛ لم يُعتمد انتهاء التوزيع'; END IF;
IF saved->>'contact_fingerprint' IS DISTINCT FROM (SELECT md5(coalesce(string_agg(to_jsonb(c)::text,'|' ORDER BY c.id),'')) FROM communication_contacts c) THEN RAISE EXCEPTION 'تغير دليل الطلاب أثناء التوزيع؛ أعد التحقق'; END IF;
SELECT jsonb_agg(v-'analysis_id' ORDER BY (v-'analysis_id')::text) INTO before_approval FROM jsonb_array_elements(coalesce(saved->'approvals','[]')) v;
SELECT jsonb_agg(to_jsonb(v)-'analysis_id' ORDER BY (to_jsonb(v)-'analysis_id')::text) INTO after_approval FROM remedial_plan_approvals v;
IF before_approval IS DISTINCT FROM after_approval THEN RAISE EXCEPTION 'الاعتمادات لا تطابق النسخة الأصلية'; END IF;
SELECT jsonb_agg(v-'analysis_id' ORDER BY (v-'analysis_id')::text) INTO before_approval FROM jsonb_array_elements(coalesce(saved->'parent_approvals','[]')) v;
SELECT jsonb_agg(to_jsonb(v)-'analysis_id' ORDER BY (to_jsonb(v)-'analysis_id')::text) INTO after_approval FROM parent_card_approvals v;
IF before_approval IS DISTINCT FROM after_approval THEN RAISE EXCEPTION 'اعتمادات الأسرة لا تطابق النسخة الأصلية'; END IF;
RETURN jsonb_build_object('backup',_backup,'scoresPreserved',true,'directoryPreserved',true); END $$;
REVOKE ALL ON FUNCTION public.result_distribution_finish(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.result_distribution_finish(uuid) TO authenticated;
