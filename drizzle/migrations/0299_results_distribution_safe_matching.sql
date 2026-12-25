CREATE OR REPLACE FUNCTION public.result_distribution_matches(_id uuid) RETURNS TABLE(source_name text,student_id uuid,class_key text,method text,candidates jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH a AS MATERIALIZED(SELECT * FROM result_analyses WHERE id=_id), names AS MATERIALIZED(SELECT DISTINCT e->>'name' n FROM a CROSS JOIN LATERAL jsonb_array_elements(a.students) e),
 directory AS MATERIALIZED(SELECT c.*,student_directory_class(c.grade) cls,array_to_string(result_name_parts(c.student_name),'') name_key FROM communication_contacts c CROSS JOIN a WHERE c.category='parent' AND split_part(student_directory_class(c.grade),':',1)=split_part(student_directory_class(a.grade),':',1)),
 preferred AS MATERIALIZED(SELECT names.n,c.id,c.student_name,c.grade,c.cls,40 overlap,CASE WHEN o.student_id=c.id THEN 4 WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(c.result_links,'[]')) l WHERE l->>'analysis_id'=_id::text AND l->>'name'=names.n) THEN 3 ELSE 2 END priority FROM names CROSS JOIN directory c LEFT JOIN result_distribution_overrides o ON o.analysis_id=_id AND o.source_name=names.n WHERE o.student_id=c.id OR c.name_key=array_to_string(result_name_parts(names.n),'') OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(c.result_links,'[]')) l WHERE l->>'analysis_id'=_id::text AND l->>'name'=names.n)),
 approximate AS MATERIALIZED(SELECT names.n,c.id,c.student_name,c.grade,c.cls,result_name_overlap(names.n,c.student_name) overlap,1 priority FROM names CROSS JOIN directory c WHERE NOT EXISTS(SELECT 1 FROM preferred p WHERE p.n=names.n) AND result_name_overlap(names.n,c.student_name)>=3),
 eligible AS MATERIALIZED(SELECT * FROM preferred UNION ALL SELECT * FROM approximate), top_candidates AS(SELECT * FROM eligible e WHERE e.priority=(SELECT max(v.priority) FROM eligible v WHERE v.n=e.n)),
 resolved AS(SELECT names.n,CASE WHEN count(t.id)=1 AND max(t.cls) NOT LIKE '%:*' THEN (array_agg(t.id))[1] END cid,CASE WHEN count(t.id)=1 AND max(t.cls) NOT LIKE '%:*' THEN max(t.cls) END cls,
 CASE WHEN count(t.id)=0 THEN 'missing' WHEN count(t.id)>1 OR max(t.cls) LIKE '%:*' THEN 'ambiguous' WHEN max(t.priority)=4 THEN 'manual' WHEN max(t.priority)=3 THEN 'linked' WHEN max(t.priority)=2 THEN 'exact' ELSE 'three-parts' END how,
 coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.student_name,'grade',t.grade,'parts',t.overlap) ORDER BY t.overlap DESC,t.student_name) FILTER(WHERE t.id IS NOT NULL),'[]') choices FROM names LEFT JOIN top_candidates t ON t.n=names.n GROUP BY names.n)
 SELECT r.n,CASE WHEN (SELECT count(*) FROM resolved x WHERE x.cid=r.cid)=1 THEN r.cid END,CASE WHEN (SELECT count(*) FROM resolved x WHERE x.cid=r.cid)=1 THEN r.cls END,
 CASE WHEN r.cid IS NOT NULL AND (SELECT count(*) FROM resolved x WHERE x.cid=r.cid)>1 THEN 'ambiguous' ELSE r.how END,r.choices FROM resolved r
$$;

CREATE OR REPLACE FUNCTION public.result_distribute_one(_id uuid,_expected timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
 DECLARE a public.result_analyses%ROWTYPE; child public.result_analyses%ROWTYPE; matches jsonb; groups jsonb; g record; plan_value jsonb; plans jsonb; st jsonb; wc jsonb; classes jsonb; new_w jsonb; ids uuid[]:='{}'; first_group boolean:=true; new_id uuid; new_grade text; teacher_ids uuid[]; teacher_names text; approvals jsonb; parent_approvals jsonb; parent_links jsonb; class_no text; wjson jsonb; map_entries jsonb; old_plan_count integer; new_plan_count integer:=0; admin boolean; changed boolean:=false;
 BEGIN admin:=auth.uid() IS NOT NULL AND has_role(auth.uid(),'admin');
 SELECT * INTO a FROM result_analyses WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR NOT(admin OR a.created_by=auth.uid() OR a.teacher_ids&&my_teacher_ids()) THEN RAISE EXCEPTION 'ليس لديك صلاحية تعديل هذا التحليل'; END IF;
 IF _expected IS NOT NULL AND a.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير التحليل؛ حدّث الصفحة قبل الحفظ'; END IF;
 LOCK TABLE communication_contacts IN SHARE MODE;
 SELECT coalesce(jsonb_agg(to_jsonb(m)),'[]') INTO matches FROM result_distribution_matches(a.id) m;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(a.students) s GROUP BY s->>'name' HAVING count(*)>1) THEN RETURN jsonb_build_object('ids',ARRAY[a.id],'changed',false,'unresolved',jsonb_array_length(a.students),'reason','duplicate'); END IF;
 SELECT coalesce(jsonb_agg(v ORDER BY v.k='unresolved' DESC, v.k),'[]') INTO groups FROM(SELECT coalesce(m->>'class_key','unresolved') k,jsonb_agg(m) items FROM jsonb_array_elements(matches) m GROUP BY coalesce(m->>'class_key','unresolved')) v;
 IF jsonb_array_length(groups)=0 THEN RETURN jsonb_build_object('ids',ARRAY[a.id],'changed',false,'unresolved',0); END IF;
 -- Group plans spanning partitions are left intact for explicit manual review, never silently copied or stripped.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(a.wizard->'plans','[]')) p WHERE jsonb_array_length(coalesce(p->'students','[]'))>1) THEN RETURN jsonb_build_object('ids',ARRAY[a.id],'changed',false,'unresolved',jsonb_array_length(a.students),'reason','group-plan'); END IF;
 approvals:=coalesce((SELECT jsonb_agg(to_jsonb(v)) FROM remedial_plan_approvals v WHERE analysis_id=a.id),'[]');
 parent_approvals:=coalesce((SELECT jsonb_agg(to_jsonb(v)) FROM parent_card_approvals v WHERE analysis_id=a.id),'[]');
 parent_links:=coalesce((SELECT jsonb_agg(to_jsonb(v)) FROM parent_followup_links v WHERE analysis_id=a.id),'[]');
 old_plan_count:=jsonb_array_length(coalesce(a.wizard->'plans','[]'));
 INSERT INTO result_distribution_backups(created_by,source_id,payload) VALUES(auth.uid(),a.id,jsonb_build_object('analysis',to_jsonb(a),'approvals',approvals,'parent_approvals',parent_approvals,'parent_links',parent_links));
 wjson:=coalesce(a.wizard,jsonb_build_object('info',jsonb_build_object('subject',a.subject),'set',jsonb_build_object('count',1,'max',a.max_score,'mode','single'),'classes',jsonb_build_array(jsonb_build_object('name',a.grade,'st',(SELECT jsonb_agg(jsonb_build_object('n',s->>'name','a',s->'score','b',NULL)) FROM jsonb_array_elements(a.students) s)))));
 FOR g IN SELECT value FROM jsonb_array_elements(groups) LOOP
 class_no:=g.value->>'k';
 new_grade:=CASE split_part(student_directory_class(a.grade),':',1) WHEN '1' THEN 'أول' WHEN '2' THEN 'ثاني' WHEN '3' THEN 'ثالث' WHEN '4' THEN 'رابع' WHEN '5' THEN 'خامس' WHEN '6' THEN 'سادس' ELSE a.grade END||' '||CASE WHEN class_no='unresolved' THEN 'غير مطابق' ELSE translate(split_part(class_no,':',2),'0123456789','٠١٢٣٤٥٦٧٨٩') END;
 SELECT coalesce(jsonb_agg(s ORDER BY ord),'[]') INTO st FROM jsonb_array_elements(a.students) WITH ORDINALITY e(s,ord) WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(g.value->'items') m WHERE m->>'source_name'=s->>'name');
 SELECT coalesce(jsonb_agg(s ORDER BY c_ord,s_ord),'[]') INTO wc FROM jsonb_array_elements(coalesce(wjson->'classes','[]')) WITH ORDINALITY c(cls,c_ord) CROSS JOIN LATERAL jsonb_array_elements(coalesce(cls->'st','[]')) WITH ORDINALITY e(s,s_ord) WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(g.value->'items') m WHERE m->>'source_name'=s->>'n');
 -- A wizard can contain inactive rows; preserve them in the original snapshot, while all saved student scores remain in one partition.
 IF jsonb_array_length(wc)<>jsonb_array_length(st) THEN RAISE EXCEPTION 'عدد الطلاب لا يطابق كشف الدرجات؛ يلزم مراجعة التحليل'; END IF;
 plans:='[]';
 FOR plan_value IN SELECT value FROM jsonb_array_elements(coalesce(a.wizard->'plans','[]')) LOOP
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(g.value->'items') m CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(plan_value->'students','[]')) pn WHERE array_to_string(result_name_parts(m->>'source_name'),'')=array_to_string(result_name_parts(pn),'')) OR (first_group AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(matches) m CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(plan_value->'students','[]')) pn WHERE array_to_string(result_name_parts(m->>'source_name'),'')=array_to_string(result_name_parts(pn),''))) THEN plans:=plans||jsonb_build_array(plan_value); END IF; END LOOP;
 new_plan_count:=new_plan_count+jsonb_array_length(plans);
 teacher_ids:=CASE WHEN class_no='unresolved' THEN '{}'::uuid[] ELSE result_class_teacher_ids(a.subject,new_grade) END;
 IF NOT admin AND (class_no='unresolved' OR NOT teacher_ids&&my_teacher_ids()) THEN RAISE EXCEPTION 'لا يمكن توزيع نتيجة خارج فصولك المسندة؛ راجع المدير'; END IF;
 SELECT coalesce(string_agg(full_name,'، ' ORDER BY full_name),'') INTO teacher_names FROM teachers WHERE id=ANY(teacher_ids);
 SELECT coalesce(jsonb_agg(jsonb_build_object('sourceName',m->>'source_name','name',c.student_name,'studentId',c.id,'grade',new_grade)) FILTER(WHERE c.id IS NOT NULL),'[]') INTO map_entries FROM jsonb_array_elements(g.value->'items') m LEFT JOIN communication_contacts c ON c.id=(m->>'student_id')::uuid;
 new_w:=jsonb_set(jsonb_set(jsonb_set(wjson,'{info}',coalesce(wjson->'info','{}')||jsonb_build_object('grade',new_grade,'teacher',teacher_names)),'{set}',coalesce(wjson->'set','{}')||jsonb_build_object('count',1)),'{classes}',jsonb_build_array((coalesce(wjson->'classes'->0,'{}')-ARRAY['name','st'])||jsonb_build_object('name',new_grade,'st',wc)))||jsonb_build_object('plans',plans,'distribution',jsonb_build_object('source',coalesce(wjson->'distribution'->'source',to_jsonb(a.id)),'class',class_no,'matches',map_entries,'unresolved',CASE WHEN class_no='unresolved' THEN jsonb_array_length(st) ELSE 0 END));
 IF first_group THEN new_id:=a.id; first_group:=false; ELSE SELECT child_id INTO new_id FROM result_distribution_links WHERE source_id=a.id AND class_key=class_no; IF new_id IS NULL THEN new_id:=gen_random_uuid(); END IF; END IF;
 child:=a; child.id:=new_id; child.grade:=new_grade; child.section:=new_grade; child.students:=st; child.wizard:=new_w; child.title:=replace(a.title,a.grade,new_grade); child.teacher_ids:=teacher_ids;
 -- Derived finals have one unique source each. Child markers are fixed in the final remap pass below.
 IF new_id<>a.id AND child.wizard ? 'derived' THEN child.wizard:=child.wizard||jsonb_build_object('derived',coalesce(child.wizard->'derived','{}')||jsonb_build_object('source',new_id::text)); END IF;
 IF new_id=a.id THEN
 IF a.grade IS DISTINCT FROM child.grade OR a.section IS DISTINCT FROM child.section OR a.wizard IS DISTINCT FROM child.wizard OR a.teacher_ids IS DISTINCT FROM child.teacher_ids THEN changed:=true; END IF;
 UPDATE result_analyses SET grade=child.grade,section=child.section,students=child.students,wizard=child.wizard,title=child.title,teacher_ids=child.teacher_ids WHERE id=new_id;
 ELSE INSERT INTO result_analyses SELECT (jsonb_populate_record(NULL::public.result_analyses,to_jsonb(child))).* ON CONFLICT(id) DO UPDATE SET grade=EXCLUDED.grade,section=EXCLUDED.section,students=EXCLUDED.students,wizard=EXCLUDED.wizard,title=EXCLUDED.title; changed:=true; END IF;
 INSERT INTO result_distribution_links(source_id,child_id,class_key) VALUES(a.id,new_id,class_no) ON CONFLICT(source_id,class_key) DO UPDATE SET child_id=EXCLUDED.child_id;
 ids:=array_append(ids,new_id);
 -- Restore immutable approval records after the normal invalidation trigger, only onto the unchanged plan it signed.
 INSERT INTO remedial_plan_approvals SELECT (jsonb_populate_record(NULL::public.remedial_plan_approvals,v||jsonb_build_object('analysis_id',new_id))).* FROM jsonb_array_elements(approvals) v WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(plans) p WHERE p->>'id'=v->>'plan_id') ON CONFLICT(analysis_id,plan_id) DO NOTHING;
 UPDATE parent_card_approvals SET analysis_id=new_id WHERE analysis_id=a.id AND EXISTS(SELECT 1 FROM jsonb_array_elements(plans) p WHERE p->>'id'=parent_card_approvals.plan_id);
 UPDATE parent_followup_links SET analysis_id=new_id WHERE analysis_id=a.id AND EXISTS(SELECT 1 FROM jsonb_array_elements(plans) p WHERE p->>'id'=parent_followup_links.plan_id);
 END LOOP;
 IF new_plan_count<>old_plan_count THEN RAISE EXCEPTION 'عدد الخطط تغير؛ أُلغي التوزيع'; END IF;
 -- Compare multisets, retaining nulls and every saved per-student field. No score can be lost, changed or duplicated.
 IF (SELECT jsonb_agg(s ORDER BY s::text) FROM jsonb_array_elements(a.students) s) IS DISTINCT FROM (SELECT jsonb_agg(s ORDER BY s::text) FROM result_analyses c CROSS JOIN LATERAL jsonb_array_elements(c.students) s WHERE c.id=ANY(ids)) THEN RAISE EXCEPTION 'تغير كشف الدرجات؛ أُلغي التوزيع'; END IF;
 IF (SELECT jsonb_agg(p ORDER BY p::text) FROM jsonb_array_elements(coalesce(a.wizard->'plans','[]')) p) IS DISTINCT FROM (SELECT jsonb_agg(p ORDER BY p::text) FROM result_analyses c CROSS JOIN LATERAL jsonb_array_elements(coalesce(c.wizard->'plans','[]')) p WHERE c.id=ANY(ids)) THEN RAISE EXCEPTION 'تغير محتوى خطة؛ أُلغي التوزيع'; END IF;
 RETURN jsonb_build_object('ids',ids,'changed',changed,'unresolved',(SELECT count(*) FROM jsonb_array_elements(matches) m WHERE m->>'student_id' IS NULL));
 END $$;

ALTER POLICY distribution_backup_admin ON public.result_distribution_backups USING((select public.has_role((select auth.uid()),'admin')));
ALTER POLICY distribution_override_admin ON public.result_distribution_overrides USING((select public.has_role((select auth.uid()),'admin')));
