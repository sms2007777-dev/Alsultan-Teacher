CREATE TABLE public.result_distribution_backups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
 source_id uuid, payload jsonb NOT NULL
);
GRANT SELECT ON public.result_distribution_backups TO authenticated;
GRANT ALL ON public.result_distribution_backups TO service_role;
ALTER TABLE public.result_distribution_backups ENABLE ROW LEVEL SECURITY;
CREATE POLICY distribution_backup_admin ON public.result_distribution_backups FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE INDEX distribution_backup_source ON public.result_distribution_backups(source_id);
CREATE TABLE public.result_distribution_links (
 source_id uuid NOT NULL, child_id uuid NOT NULL REFERENCES public.result_analyses(id) ON DELETE CASCADE,
 class_key text NOT NULL, PRIMARY KEY(source_id,class_key)
);
GRANT SELECT ON public.result_distribution_links TO authenticated;
GRANT ALL ON public.result_distribution_links TO service_role;
ALTER TABLE public.result_distribution_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY distribution_links_read ON public.result_distribution_links FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.result_analyses a WHERE a.id=child_id));
CREATE INDEX distribution_links_child ON public.result_distribution_links(child_id);
CREATE TABLE public.result_distribution_overrides (
 analysis_id uuid NOT NULL REFERENCES public.result_analyses(id) ON DELETE CASCADE, source_name text NOT NULL,
 student_id uuid NOT NULL REFERENCES public.communication_contacts(id), PRIMARY KEY(analysis_id,source_name)
);
GRANT SELECT ON public.result_distribution_overrides TO authenticated;
GRANT ALL ON public.result_distribution_overrides TO service_role;
ALTER TABLE public.result_distribution_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY distribution_override_admin ON public.result_distribution_overrides FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE INDEX distribution_override_student ON public.result_distribution_overrides(student_id);

CREATE OR REPLACE FUNCTION public.result_name_parts(_name text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(array_agg(v),'{}') FROM unnest(regexp_split_to_array(regexp_replace(student_directory_norm(regexp_replace(coalesce(_name,''),'[^ء-يA-Za-z ]',' ','g')),'عبد\s+','عبد','g'),'\s+')) v WHERE v<>'' AND v NOT IN('بن','ابن')
$$;
CREATE OR REPLACE FUNCTION public.result_name_overlap(_a text,_b text) RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
 DECLARE a text[]:=result_name_parts(_a); b text[]:=result_name_parts(_b); prev integer[]; curr integer[]; i integer; j integer;
 BEGIN IF cardinality(a)=0 OR cardinality(b)=0 OR cardinality(a)>40 OR cardinality(b)>40 THEN RETURN 0; END IF;
 prev:=array_fill(0,ARRAY[cardinality(b)+1]);
 FOR i IN 1..cardinality(a) LOOP curr:=array_fill(0,ARRAY[cardinality(b)+1]); FOR j IN 1..cardinality(b) LOOP
 curr[j+1]:=CASE WHEN a[i]=b[j] THEN prev[j]+1 ELSE greatest(prev[j+1],curr[j]) END; END LOOP; prev:=curr; END LOOP;
 RETURN prev[cardinality(b)+1]; END $$;
REVOKE ALL ON FUNCTION public.result_name_parts(text),public.result_name_overlap(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.result_name_parts(text),public.result_name_overlap(text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.result_subject_key(_s text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE student_directory_norm(btrim(_s)) WHEN 'دين' THEN 'الدراسات الاسلاميه' WHEN 'لغتي' THEN 'اللغه العربيه' WHEN 'E' THEN 'اللغه الانجليزيه' WHEN 'انجليزي' THEN 'اللغه الانجليزيه' WHEN 'رياضيات' THEN 'الرياضيات' WHEN 'علوم' THEN 'العلوم' WHEN 'اجتماع' THEN 'الدراسات الاجتماعيه' WHEN 'اجتماعيات' THEN 'الدراسات الاجتماعيه' WHEN 'رقميه' THEN 'المهارات الرقميه' WHEN 'اسريه' THEN 'المهارات الحياتيه' WHEN 'بدنيه' THEN 'التربيه البدنيه' WHEN 'فنيه' THEN 'التربيه الفنيه' ELSE student_directory_norm(btrim(_s)) END
$$;
CREATE OR REPLACE FUNCTION public.result_class_teacher_ids(_subject text,_class text) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH schedule_teachers AS(SELECT DISTINCT teacher_id FROM teacher_schedule), scopes AS (
 SELECT teacher_id,subject,student_directory_class(grade||' / '||section) class_key FROM teacher_schedule
 UNION ALL SELECT teacher_id,subject,student_directory_class(grade||' / '||section) FROM teacher_assignments WHERE teacher_id NOT IN(SELECT teacher_id FROM schedule_teachers))
 SELECT coalesce(array_agg(DISTINCT teacher_id),'{}') FROM scopes WHERE class_key=student_directory_class(_class) AND result_subject_key(subject)=result_subject_key(_subject)
$$;
REVOKE ALL ON FUNCTION public.result_class_teacher_ids(text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.result_distribution_matches(_id uuid) RETURNS TABLE(source_name text,student_id uuid,class_key text,method text,candidates jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH a AS MATERIALIZED(SELECT * FROM result_analyses WHERE id=_id), names AS MATERIALIZED(SELECT DISTINCT e->>'name' n,array_to_string(result_name_parts(e->>'name'),'') name_key FROM a CROSS JOIN LATERAL jsonb_array_elements(a.students) e),
 directory AS MATERIALIZED(SELECT c.*,student_directory_class(c.grade) cls,array_to_string(result_name_parts(c.student_name),'') name_key FROM communication_contacts c CROSS JOIN a WHERE c.category='parent' AND split_part(student_directory_class(c.grade),':',1)=split_part(student_directory_class(a.grade),':',1)),
 preferred AS MATERIALIZED(SELECT names.n,c.id,c.student_name,c.grade,c.cls,40 overlap,CASE WHEN o.student_id=c.id THEN 4 WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(c.result_links,'[]')) l WHERE l->>'analysis_id'=_id::text AND l->>'name'=names.n) THEN 3 ELSE 2 END priority FROM names CROSS JOIN directory c LEFT JOIN result_distribution_overrides o ON o.analysis_id=_id AND o.source_name=names.n WHERE o.student_id=c.id OR c.name_key=names.name_key OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(c.result_links,'[]')) l WHERE l->>'analysis_id'=_id::text AND l->>'name'=names.n)),
 approximate AS MATERIALIZED(SELECT names.n,c.id,c.student_name,c.grade,c.cls,result_name_overlap(names.n,c.student_name) overlap,1 priority FROM names CROSS JOIN directory c WHERE NOT EXISTS(SELECT 1 FROM preferred p WHERE p.n=names.n) AND result_name_overlap(names.n,c.student_name)>=3),
 eligible AS MATERIALIZED(SELECT * FROM preferred UNION ALL SELECT * FROM approximate), top_candidates AS(SELECT * FROM eligible e WHERE e.priority=(SELECT max(v.priority) FROM eligible v WHERE v.n=e.n)),
 resolved AS(SELECT names.n,CASE WHEN count(t.id)=1 AND max(t.cls) NOT LIKE '%:*' THEN (array_agg(t.id))[1] END cid,CASE WHEN count(t.id)=1 AND max(t.cls) NOT LIKE '%:*' THEN max(t.cls) END cls,
 CASE WHEN count(t.id)=0 THEN 'missing' WHEN count(t.id)>1 OR max(t.cls) LIKE '%:*' THEN 'ambiguous' WHEN max(t.priority)=4 THEN 'manual' WHEN max(t.priority)=3 THEN 'linked' WHEN max(t.priority)=2 THEN 'exact' ELSE 'three-parts' END how,
 coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.student_name,'grade',t.grade,'parts',t.overlap) ORDER BY t.overlap DESC,t.student_name) FILTER(WHERE t.id IS NOT NULL),'[]') choices FROM names LEFT JOIN top_candidates t ON t.n=names.n GROUP BY names.n)
 SELECT r.n,CASE WHEN (SELECT count(*) FROM resolved x WHERE x.cid=r.cid)=1 THEN r.cid END,CASE WHEN (SELECT count(*) FROM resolved x WHERE x.cid=r.cid)=1 THEN r.cls END,
 CASE WHEN r.cid IS NOT NULL AND (SELECT count(*) FROM resolved x WHERE x.cid=r.cid)>1 THEN 'ambiguous' ELSE r.how END,r.choices FROM resolved r
$$;
REVOKE ALL ON FUNCTION public.result_distribution_matches(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.result_distribution_preview(_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
 BEGIN IF auth.uid() IS NULL OR NOT has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'مراجعة المطابقة متاحة للمدير فقط'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'grade',a.grade,'subject',a.subject,'expected',a.updated_at,'matches',(SELECT jsonb_agg(to_jsonb(m)) FROM result_distribution_matches(a.id) m))) FROM result_analyses a WHERE _id IS NULL OR a.id=_id),'[]'); END $$;
REVOKE ALL ON FUNCTION public.result_distribution_preview(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.result_distribution_preview(uuid) TO authenticated;

-- The original ID is retained by one partition. Every changed original and its dependent records are snapshotted first.
CREATE OR REPLACE FUNCTION public.result_distribute_one(_id uuid,_expected timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
 DECLARE a public.result_analyses%ROWTYPE; child public.result_analyses%ROWTYPE; matches jsonb; groups jsonb; g record; plan_value jsonb; plans jsonb; st jsonb; wc jsonb; classes jsonb; new_w jsonb; ids uuid[]:='{}'; first_group boolean:=true; new_id uuid; new_grade text; teacher_ids uuid[]; teacher_names text; approvals jsonb; parent_approvals jsonb; parent_links jsonb; class_no text; wjson jsonb; map_entries jsonb; old_plan_count integer; new_plan_count integer:=0; admin boolean; changed boolean:=false; root_id uuid; existing public.result_analyses%ROWTYPE; before_students jsonb; before_plans jsonb; used_original boolean:=false;
 BEGIN admin:=auth.uid() IS NOT NULL AND has_role(auth.uid(),'admin');
 SELECT * INTO a FROM result_analyses WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR NOT(admin OR a.created_by=auth.uid() OR a.teacher_ids&&my_teacher_ids()) THEN RAISE EXCEPTION 'ليس لديك صلاحية تعديل هذا التحليل'; END IF;
 IF _expected IS NOT NULL AND a.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغير التحليل؛ حدّث الصفحة قبل الحفظ'; END IF;
 LOCK TABLE communication_contacts IN SHARE MODE; root_id:=coalesce((a.wizard->'distribution'->>'source')::uuid,a.id); before_students:=a.students; before_plans:=coalesce(a.wizard->'plans','[]');
 SELECT coalesce(jsonb_agg(to_jsonb(m)),'[]') INTO matches FROM result_distribution_matches(a.id) m;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(a.students) s GROUP BY s->>'name' HAVING count(*)>1) THEN RETURN jsonb_build_object('ids',ARRAY[a.id],'changed',false,'unresolved',jsonb_array_length(a.students),'reason','duplicate'); END IF;
 SELECT coalesce(jsonb_agg(v ORDER BY v.k='unresolved' ASC, v.k),'[]') INTO groups FROM(SELECT coalesce(m->>'class_key','unresolved') k,jsonb_agg(m) items FROM jsonb_array_elements(matches) m GROUP BY coalesce(m->>'class_key','unresolved')) v;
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
 teacher_ids:=CASE WHEN class_no='unresolved' THEN a.teacher_ids ELSE result_class_teacher_ids(a.subject,new_grade) END;
 IF NOT admin AND class_no<>'unresolved' AND NOT teacher_ids&&my_teacher_ids() THEN RAISE EXCEPTION 'لا يمكن توزيع نتيجة خارج فصولك المسندة؛ راجع المدير'; END IF;
 SELECT coalesce(string_agg(full_name,'، ' ORDER BY full_name),'') INTO teacher_names FROM teachers WHERE id=ANY(teacher_ids); IF class_no='unresolved' THEN teacher_names:=coalesce(a.wizard->'info'->>'teacher',''); END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('sourceName',m->>'source_name','name',c.student_name,'studentId',c.id,'grade',new_grade)) FILTER(WHERE c.id IS NOT NULL),'[]') INTO map_entries FROM jsonb_array_elements(g.value->'items') m LEFT JOIN communication_contacts c ON c.id=(m->>'student_id')::uuid;
 new_w:=jsonb_set(jsonb_set(jsonb_set(wjson,'{info}',coalesce(wjson->'info','{}')||jsonb_build_object('grade',new_grade,'teacher',teacher_names)),'{set}',coalesce(wjson->'set','{}')||jsonb_build_object('count',1)),'{classes}',jsonb_build_array((coalesce(wjson->'classes'->0,'{}')-ARRAY['name','st'])||jsonb_build_object('name',new_grade,'st',wc)))||jsonb_build_object('plans',plans,'distribution',jsonb_build_object('source',coalesce(wjson->'distribution'->'source',to_jsonb(a.id)),'class',class_no,'matches',map_entries,'unresolved',CASE WHEN class_no='unresolved' THEN jsonb_array_length(st) ELSE 0 END));
 SELECT child_id INTO new_id FROM result_distribution_links WHERE source_id=root_id AND class_key=class_no;
 IF new_id IS NULL AND NOT used_original THEN new_id:=a.id; END IF;
 IF new_id IS NULL THEN new_id:=gen_random_uuid(); END IF;
 IF new_id=a.id THEN used_original:=true; END IF;
 first_group:=false;
 existing:=NULL;
 IF new_id<>a.id THEN SELECT * INTO existing FROM result_analyses WHERE id=new_id FOR UPDATE;
 IF existing.id IS NOT NULL THEN
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(st) incoming JOIN jsonb_array_elements(existing.students) saved ON array_to_string(result_name_parts(incoming->>'name'),'')=array_to_string(result_name_parts(saved->>'name'),'')) THEN RAISE EXCEPTION 'يوجد طالب بالفعل في فصل المطابقة؛ راجع السجل دون دمج الدرجات'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(plans) incoming JOIN jsonb_array_elements(coalesce(existing.wizard->'plans','[]')) saved ON incoming->>'id'=saved->>'id') THEN RAISE EXCEPTION 'الخطة موجودة في الفصل المستهدف؛ لم يُحفظ أي تعديل'; END IF;
 before_students:=before_students||existing.students; before_plans:=before_plans||coalesce(existing.wizard->'plans','[]');
 st:=existing.students||st;
 wc:=coalesce(existing.wizard->'classes'->0->'st','[]')||wc;
 plans:=coalesce(existing.wizard->'plans','[]')||plans;
 new_w:=jsonb_set(jsonb_set(coalesce(existing.wizard,new_w),'{classes}',jsonb_build_array((coalesce(existing.wizard->'classes'->0,'{}')-ARRAY['name','st'])||jsonb_build_object('name',new_grade,'st',wc))),'{plans}',plans)||jsonb_build_object('distribution',(new_w->'distribution')||jsonb_build_object('matches',coalesce(existing.wizard->'distribution'->'matches','[]')||map_entries));
 END IF; END IF;
 child:=a; child.id:=new_id; child.grade:=new_grade; child.section:=new_grade; child.students:=st; child.wizard:=new_w; child.title:=replace(a.title,a.grade,new_grade); child.teacher_ids:=teacher_ids;
 -- Derived finals have one unique source each. Child markers are fixed in the final remap pass below.
 IF new_id<>a.id AND child.wizard ? 'derived' THEN child.wizard:=child.wizard||jsonb_build_object('derived',coalesce(child.wizard->'derived','{}')||jsonb_build_object('source',new_id::text)); END IF;
 IF new_id=a.id THEN
 IF a.grade IS DISTINCT FROM child.grade OR a.section IS DISTINCT FROM child.section OR a.wizard IS DISTINCT FROM child.wizard OR a.teacher_ids IS DISTINCT FROM child.teacher_ids THEN changed:=true; END IF;
 UPDATE result_analyses SET grade=child.grade,section=child.section,students=child.students,wizard=child.wizard,title=child.title,teacher_ids=child.teacher_ids WHERE id=new_id;
 ELSE INSERT INTO result_analyses SELECT (jsonb_populate_record(NULL::public.result_analyses,to_jsonb(child))).* ON CONFLICT(id) DO UPDATE SET grade=EXCLUDED.grade,section=EXCLUDED.section,students=EXCLUDED.students,wizard=EXCLUDED.wizard,title=EXCLUDED.title; changed:=true; END IF;
 INSERT INTO result_distribution_links(source_id,child_id,class_key) VALUES(root_id,new_id,class_no) ON CONFLICT(source_id,class_key) DO UPDATE SET child_id=EXCLUDED.child_id;
 ids:=array_append(ids,new_id);
 -- Restore immutable approval records after the normal invalidation trigger, only onto the unchanged plan it signed.
 INSERT INTO remedial_plan_approvals SELECT (jsonb_populate_record(NULL::public.remedial_plan_approvals,v||jsonb_build_object('analysis_id',new_id))).* FROM jsonb_array_elements(approvals) v WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(plans) p WHERE p->>'id'=v->>'plan_id') ON CONFLICT(analysis_id,plan_id) DO NOTHING;
 UPDATE parent_card_approvals SET analysis_id=new_id WHERE analysis_id=a.id AND EXISTS(SELECT 1 FROM jsonb_array_elements(plans) p WHERE p->>'id'=parent_card_approvals.plan_id);
 UPDATE parent_followup_links SET analysis_id=new_id WHERE analysis_id=a.id AND EXISTS(SELECT 1 FROM jsonb_array_elements(plans) p WHERE p->>'id'=parent_followup_links.plan_id);
 END LOOP;
 IF NOT used_original THEN UPDATE result_analyses SET students='[]',wizard=jsonb_set(jsonb_set(coalesce(wizard,'{}'),'{classes}','[]'),'{plans}','[]')||jsonb_build_object('distributionEmpty',true) WHERE id=a.id; ids:=array_append(ids,a.id); END IF;
 DELETE FROM remedial_plan_approvals original WHERE original.analysis_id=a.id AND NOT EXISTS(SELECT 1 FROM result_analyses curr CROSS JOIN LATERAL jsonb_array_elements(coalesce(curr.wizard->'plans','[]')) pp WHERE curr.id=a.id AND pp->>'id'=original.plan_id);
 IF new_plan_count<>old_plan_count THEN RAISE EXCEPTION 'عدد الخطط تغير؛ أُلغي التوزيع'; END IF;
 -- Compare multisets, retaining nulls and every saved per-student field. No score can be lost, changed or duplicated.
 IF (SELECT jsonb_agg(s ORDER BY s::text) FROM jsonb_array_elements(before_students) s) IS DISTINCT FROM (SELECT jsonb_agg(s ORDER BY s::text) FROM result_analyses c CROSS JOIN LATERAL jsonb_array_elements(c.students) s WHERE c.id=ANY(ids)) THEN RAISE EXCEPTION 'تغير كشف الدرجات؛ أُلغي التوزيع'; END IF;
 IF (SELECT jsonb_agg(p ORDER BY p::text) FROM jsonb_array_elements(before_plans) p) IS DISTINCT FROM (SELECT jsonb_agg(p ORDER BY p::text) FROM result_analyses c CROSS JOIN LATERAL jsonb_array_elements(coalesce(c.wizard->'plans','[]')) p WHERE c.id=ANY(ids)) THEN RAISE EXCEPTION 'تغير محتوى خطة؛ أُلغي التوزيع'; END IF;
 RETURN jsonb_build_object('ids',ids,'changed',changed,'unresolved',(SELECT count(*) FROM jsonb_array_elements(matches) m WHERE m->>'student_id' IS NULL));
 END $$;
REVOKE ALL ON FUNCTION public.result_distribute_one(uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.result_distribute_one(uuid,timestamptz) TO authenticated;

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
REVOKE ALL ON FUNCTION public.result_distribution_apply(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.result_distribution_apply(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_distributed_result(_id uuid,_expected timestamptz,_row jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
 r:=result_distribute_one(next.id); RETURN r||jsonb_build_object('id',next.id); END $$;
REVOKE ALL ON FUNCTION public.save_distributed_result(uuid,timestamptz,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_distributed_result(uuid,timestamptz,jsonb) TO authenticated;
