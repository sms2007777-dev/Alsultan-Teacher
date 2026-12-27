-- أسماء بديلة مؤكدة (مثل الأسماء المكتوبة بالإنجليزية في ملفات الدرجات) تُربط بطالب الدليل دون تغيير الدرجات.
CREATE TABLE public.result_name_aliases (
 name_key text PRIMARY KEY, source_name text NOT NULL,
 student_id uuid NOT NULL REFERENCES public.communication_contacts(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.result_name_aliases TO authenticated;
GRANT ALL ON public.result_name_aliases TO service_role;
ALTER TABLE public.result_name_aliases ENABLE ROW LEVEL SECURITY;
CREATE POLICY result_alias_admin_read ON public.result_name_aliases FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE INDEX result_alias_student ON public.result_name_aliases(student_id);

CREATE OR REPLACE FUNCTION public.result_name_key(_name text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT upper(array_to_string(result_name_parts(_name),''))
$$;
REVOKE ALL ON FUNCTION public.result_name_key(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.result_name_key(text) TO authenticated,service_role;

-- روابط أسماء تحليل فصل محدد بطلاب الفصل نفسه في الدليل: يدوي ثم مطابق ثم محفوظ ثم اسم بديل ثم أعلى تطابق مرتب (٣ أجزاء فأكثر) بشرط التفرد.
CREATE OR REPLACE FUNCTION public.result_name_links(_id uuid,_grade text,_students jsonb,_wizard jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH names AS MATERIALIZED(
  SELECT DISTINCT n, result_name_key(n) k FROM (
   SELECT e->>'name' n FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_students)='array' THEN _students ELSE '[]' END) e
   UNION SELECT s->>'n' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_wizard->'classes')='array' THEN _wizard->'classes' ELSE '[]' END) c
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c->'st')='array' THEN c->'st' ELSE '[]' END) s) v WHERE btrim(coalesce(n,''))<>''),
 directory AS MATERIALIZED(SELECT c.id,c.student_name,result_name_key(c.student_name) k FROM communication_contacts c
  WHERE c.category='parent' AND student_directory_class(c.grade)=student_directory_class(_grade)),
 old AS(SELECT m->>'sourceName' n,m->>'studentId' sid FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_wizard->'distribution'->'matches')='array' THEN _wizard->'distribution'->'matches' ELSE '[]' END) m),
 cand AS MATERIALIZED(
  SELECT names.n,d.id,d.student_name,5 pri,40 ov FROM names JOIN result_distribution_overrides o ON o.analysis_id=_id AND o.source_name=names.n JOIN directory d ON d.id=o.student_id
  UNION ALL SELECT names.n,d.id,d.student_name,4,40 FROM names JOIN directory d ON d.k=names.k
  UNION ALL SELECT names.n,d.id,d.student_name,3,40 FROM names JOIN old ON old.n=names.n JOIN directory d ON d.id::text=old.sid
  UNION ALL SELECT names.n,d.id,d.student_name,2,40 FROM names JOIN result_name_aliases a ON a.name_key=names.k JOIN directory d ON d.id=a.student_id
  UNION ALL SELECT names.n,d.id,d.student_name,1,result_name_overlap(names.n,d.student_name) FROM names CROSS JOIN directory d WHERE result_name_overlap(names.n,d.student_name)>=3),
 best AS(SELECT DISTINCT c.n,c.id,c.student_name,c.pri FROM cand c WHERE (c.pri,c.ov)=(SELECT x.pri,x.ov FROM cand x WHERE x.n=c.n ORDER BY x.pri DESC,x.ov DESC LIMIT 1)),
 single AS(SELECT b.* FROM best b WHERE (SELECT count(*) FROM best x WHERE x.n=b.n)=1),
 final AS(SELECT s.* FROM single s WHERE NOT EXISTS(SELECT 1 FROM single x WHERE x.id=s.id AND x.n<>s.n AND x.pri>=s.pri))
 SELECT coalesce(jsonb_agg(jsonb_build_object('sourceName',n,'name',student_name,'studentId',id,'grade',_grade) ORDER BY n) FILTER(WHERE n<>student_name),'[]') FROM final
$$;
REVOKE ALL ON FUNCTION public.result_name_links(uuid,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.result_analyses_link_names() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
 BEGIN
 IF NEW.wizard IS NULL OR jsonb_typeof(NEW.wizard)<>'object' OR student_directory_class(NEW.grade) !~ '^[1-6]:[1-9][0-9]*$' THEN RETURN NEW; END IF;
 NEW.wizard:=jsonb_set(NEW.wizard,'{distribution}',coalesce(NEW.wizard->'distribution','{}')||jsonb_build_object('matches',result_name_links(NEW.id,NEW.grade,NEW.students,NEW.wizard)));
 RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.result_analyses_link_names() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER result_analyses_link_names BEFORE INSERT OR UPDATE OF students,wizard,grade ON public.result_analyses FOR EACH ROW EXECUTE FUNCTION public.result_analyses_link_names();

-- إعادة الربط لا تغيّر تاريخ آخر تعديل، حتى لا يختل ترتيب التحليلات.
DROP TRIGGER result_analyses_set_updated_at ON public.result_analyses;
CREATE TRIGGER result_analyses_set_updated_at BEFORE UPDATE ON public.result_analyses FOR EACH ROW
 WHEN (coalesce(current_setting('app.result_relink',true),'')<>'on') EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.result_relink_names(_grade_no text DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
 DECLARE n integer;
 BEGIN PERFORM set_config('app.result_relink','on',true);
 UPDATE result_analyses a SET wizard=a.wizard WHERE a.wizard IS NOT NULL AND student_directory_class(a.grade) ~ '^[1-6]:[1-9][0-9]*$'
  AND (_grade_no IS NULL OR split_part(student_directory_class(a.grade),':',1)=_grade_no)
  AND coalesce(a.wizard->'distribution'->'matches','[]') IS DISTINCT FROM result_name_links(a.id,a.grade,a.students,a.wizard);
 GET DIAGNOSTICS n=ROW_COUNT; PERFORM set_config('app.result_relink','',true); RETURN n; END $$;
REVOKE ALL ON FUNCTION public.result_relink_names(text) FROM PUBLIC,anon,authenticated;
