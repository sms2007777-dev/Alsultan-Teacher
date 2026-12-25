CREATE OR REPLACE FUNCTION public.result_distribution_apply(_overrides jsonb DEFAULT '[]') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
 #variable_conflict use_column
 DECLARE a record; v jsonb; r jsonb; changed integer:=0; unresolved integer:=0; before_scores text; after_scores text; before_contacts text; before_approvals integer; approval_fingerprint text; parent_fingerprint text; batch uuid; w jsonb; source uuid; dest uuid; fp jsonb; pf jsonb; new_pf jsonb; new_plans jsonb;
 BEGIN IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'توزيع النتائج متاح للمدير فقط'; END IF;
 LOCK TABLE result_analyses IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE communication_contacts IN SHARE MODE;
 SELECT md5(coalesce(string_agg(s::text,'|' ORDER BY s::text),'')) INTO before_scores FROM result_analyses a CROSS JOIN LATERAL jsonb_array_elements(a.students) s;
 SELECT md5(coalesce(string_agg(to_jsonb(c)::text,'|' ORDER BY c.id),'')) INTO before_contacts FROM communication_contacts c;
 SELECT count(*) INTO before_approvals FROM remedial_plan_approvals;
 SELECT md5(coalesce(string_agg((to_jsonb(v)-'analysis_id')::text,'|' ORDER BY (to_jsonb(v)-'analysis_id')::text),'')) INTO approval_fingerprint FROM remedial_plan_approvals v;
 SELECT md5(coalesce(string_agg((to_jsonb(v)-'analysis_id')::text,'|' ORDER BY (to_jsonb(v)-'analysis_id')::text),'')) INTO parent_fingerprint FROM parent_card_approvals v;
 INSERT INTO result_distribution_backups(created_by,payload) VALUES(auth.uid(),jsonb_build_object('analyses',(SELECT jsonb_agg(to_jsonb(a)) FROM result_analyses a),'approvals',(SELECT jsonb_agg(to_jsonb(a)) FROM remedial_plan_approvals a),'parent_approvals',(SELECT jsonb_agg(to_jsonb(a)) FROM parent_card_approvals a),'parent_links',(SELECT jsonb_agg(to_jsonb(a)) FROM parent_followup_links a),'standalone_plans',(SELECT jsonb_agg(to_jsonb(a)) FROM remedial_plans a),'enrichment',(SELECT jsonb_agg(to_jsonb(a)) FROM enrichment_docs a),'contact_fingerprint',before_contacts,'score_fingerprint',before_scores)) RETURNING id INTO batch;
 FOR v IN SELECT value FROM jsonb_array_elements(_overrides) LOOP
 IF NOT EXISTS(SELECT 1 FROM result_analyses a CROSS JOIN LATERAL jsonb_array_elements(a.students) s WHERE a.id=(v->>'analysisId')::uuid AND s->>'name'=v->>'sourceName') THEN RAISE EXCEPTION 'الاسم غير موجود في التحليل'; END IF;
 IF NOT EXISTS(SELECT 1 FROM communication_contacts c JOIN result_analyses a ON a.id=(v->>'analysisId')::uuid WHERE c.id=(v->>'studentId')::uuid AND c.category='parent' AND split_part(student_directory_class(c.grade),':',1)=split_part(student_directory_class(a.grade),':',1)) THEN RAISE EXCEPTION 'الطالب المحدد خارج الصف'; END IF;
 INSERT INTO result_distribution_overrides VALUES((v->>'analysisId')::uuid,v->>'sourceName',(v->>'studentId')::uuid) ON CONFLICT(analysis_id,source_name) DO UPDATE SET student_id=EXCLUDED.student_id;
 END LOOP;
 FOR a IN SELECT id,grade,wizard FROM result_analyses WHERE wizard->'plans' IS NOT NULL LOOP
 new_plans:='[]';
 FOR fp IN SELECT value FROM jsonb_array_elements(coalesce(a.wizard->'plans','[]')) LOOP
 IF fp->'periodFollowups' IS NOT NULL THEN
 new_pf:='[]'; FOR pf IN SELECT value FROM jsonb_array_elements(fp->'periodFollowups') LOOP
 dest:=NULL; IF pf->>'analysisId' ~ '^[0-9a-f-]{36}$' THEN SELECT child_id INTO dest FROM result_distribution_links WHERE source_id=(pf->>'analysisId')::uuid AND class_key=student_directory_class(a.grade); END IF;
 new_pf:=new_pf||jsonb_build_array(CASE WHEN dest IS NOT NULL THEN pf||jsonb_build_object('analysisId',dest) ELSE pf END); END LOOP;
 fp:=jsonb_set(fp,'{periodFollowups}',new_pf); END IF;
 new_plans:=new_plans||jsonb_build_array(fp); END LOOP;
 IF new_plans IS DISTINCT FROM a.wizard->'plans' THEN UPDATE result_analyses SET wizard=jsonb_set(wizard,'{plans}',new_plans) WHERE id=a.id; END IF; END LOOP;
 FOR a IN SELECT id FROM result_analyses ORDER BY created_at,id LOOP
 r:=result_distribute_one(a.id); IF (r->>'changed')::boolean THEN changed:=changed+1; END IF; unresolved:=unresolved+coalesce((r->>'unresolved')::integer,0); END LOOP;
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
 SELECT md5(coalesce(string_agg(s::text,'|' ORDER BY s::text),'')) INTO after_scores FROM result_analyses a CROSS JOIN LATERAL jsonb_array_elements(a.students) s;
 IF before_scores IS DISTINCT FROM after_scores OR before_contacts IS DISTINCT FROM (SELECT md5(coalesce(string_agg(to_jsonb(c)::text,'|' ORDER BY c.id),'')) FROM communication_contacts c) OR before_approvals<>(SELECT count(*) FROM remedial_plan_approvals) THEN RAISE EXCEPTION 'فشل تحقق حفظ الدرجات أو الاعتمادات أو دليل الطلاب؛ لم يُنفذ التوزيع'; END IF;
 IF approval_fingerprint IS DISTINCT FROM (SELECT md5(coalesce(string_agg((to_jsonb(v)-'analysis_id')::text,'|' ORDER BY (to_jsonb(v)-'analysis_id')::text),'')) FROM remedial_plan_approvals v) OR parent_fingerprint IS DISTINCT FROM (SELECT md5(coalesce(string_agg((to_jsonb(v)-'analysis_id')::text,'|' ORDER BY (to_jsonb(v)-'analysis_id')::text),'')) FROM parent_card_approvals v) THEN RAISE EXCEPTION 'تغير اعتماد أو توقيع؛ أُلغي التوزيع'; END IF;
 RETURN jsonb_build_object('changed',changed,'unresolved',unresolved,'backup',batch,'scoresPreserved',true,'directoryPreserved',true); END $$;
