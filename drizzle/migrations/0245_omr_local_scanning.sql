CREATE FUNCTION public.can_use_omr() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.has_role(auth.uid(),'admin') OR 'لجنة الكنترول' = ANY(public.my_assignment_titles()) $$;
REVOKE ALL ON FUNCTION public.can_use_omr() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_use_omr() TO authenticated,service_role;
ALTER POLICY "Admins read omr exams" ON public.omr_exams USING ((select public.can_use_omr()));
CREATE FUNCTION public.omr_roster(_exam uuid) RETURNS TABLE(id uuid,name text,grade text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT c.id,c.student_name,c.grade FROM public.communication_contacts c JOIN public.omr_exams e ON e.id=_exam WHERE public.can_use_omr() AND c.category='parent' AND c.student_name IS NOT NULL AND trim(split_part(c.grade,'/',1))=trim(e.grade) AND (e.section='' OR trim(split_part(c.grade,'/',2))=trim(e.section)) ORDER BY c.grade,c.student_name $$;
REVOKE ALL ON FUNCTION public.omr_roster(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.omr_roster(uuid) TO authenticated,service_role;
CREATE TABLE public.omr_scans(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),exam_id uuid NOT NULL REFERENCES public.omr_exams(id),student_id uuid NOT NULL REFERENCES public.communication_contacts(id),page_index integer NOT NULL CHECK(page_index>=0),image_path text NOT NULL,answers jsonb NOT NULL,scores jsonb NOT NULL,status text NOT NULL CHECK(status IN ('read','review')),engine_version text NOT NULL DEFAULT 'local-1',created_by uuid NOT NULL DEFAULT auth.uid(),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(exam_id,student_id,page_index));
GRANT SELECT ON public.omr_scans TO authenticated;
GRANT ALL ON public.omr_scans TO service_role;
ALTER TABLE public.omr_scans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "OMR authorized read scans" ON public.omr_scans FOR SELECT TO authenticated USING ((select public.can_use_omr()));
CREATE INDEX omr_scans_student_idx ON public.omr_scans(student_id);
CREATE INDEX omr_scans_created_by_idx ON public.omr_scans(created_by);
CREATE FUNCTION public.omr_guard_locked() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF OLD.locked AND (NEW.title,NEW.subject,NEW.grade,NEW.section,NEW.question_count,NEW.option_count,NEW.parts,NEW.answer_key,NEW.restart_numbering,NEW.locked) IS DISTINCT FROM (OLD.title,OLD.subject,OLD.grade,OLD.section,OLD.question_count,OLD.option_count,OLD.parts,OLD.answer_key,OLD.restart_numbering,OLD.locked) THEN RAISE EXCEPTION 'نموذج الإجابة مقفل ولا يمكن تغييره'; END IF; RETURN NEW; END $$;
CREATE TRIGGER omr_locked_guard BEFORE UPDATE ON public.omr_exams FOR EACH ROW EXECUTE FUNCTION public.omr_guard_locked();
CREATE FUNCTION public.omr_save_scan(_exam uuid,_student uuid,_page integer,_path text,_answers jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.omr_exams; parts jsonb; p jsonb; k jsonb; a jsonb; n integer; i integer; pi integer:=0; col integer:=0; expected integer:=0; totalcols integer:=0; answer_count integer:=0; score numeric; section_score numeric; max_score numeric; chosen integer; st text; scores jsonb:='[]'; needs_review boolean:=false; result uuid;
BEGIN
IF NOT public.can_use_omr() THEN RAISE EXCEPTION 'غير مصرح'; END IF;
SELECT * INTO e FROM public.omr_exams WHERE id=_exam FOR SHARE;
IF e.id IS NULL OR NOT e.locked THEN RAISE EXCEPTION 'اقفل نموذج الإجابة قبل التصحيح'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.omr_roster(_exam) WHERE id=_student) THEN RAISE EXCEPTION 'الطالب غير مسجل في فصل الاختبار'; END IF;
IF _path NOT LIKE auth.uid()::text||'/'||_exam::text||'/'||_student::text||'/'||_page::text||'-%' OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='omr-sheets' AND name=_path AND owner_id=auth.uid()::text) THEN RAISE EXCEPTION 'الصورة غير محفوظة لصاحب العملية'; END IF;
parts:=CASE WHEN jsonb_array_length(e.parts)>0 THEN e.parts ELSE jsonb_build_array(jsonb_build_object('subject',e.subject,'answer_key',e.answer_key,'question_count',e.question_count)) END;
FOR p IN SELECT value FROM jsonb_array_elements(parts) LOOP totalcols:=totalcols+ceil(jsonb_array_length(p->'answer_key')/20.0)::integer; END LOOP;
IF _page<0 OR _page>=ceil(totalcols/3.0) OR jsonb_typeof(_answers)<>'array' OR jsonb_array_length(_answers)>60 THEN RAISE EXCEPTION 'صفحة أو إجابات غير صالحة'; END IF;
FOR p IN SELECT value FROM jsonb_array_elements(parts) LOOP
section_score:=0; max_score:=0; n:=jsonb_array_length(p->'answer_key');
FOR i IN 0..n-1 LOOP
IF (col+i/20)/3=_page THEN
expected:=expected+1; k:=p->'answer_key'->i;
SELECT value INTO a FROM jsonb_array_elements(_answers) WHERE (value->>'partIndex')::integer=pi AND (value->>'localIndex')::integer=i;
IF a IS NULL OR (SELECT count(*) FROM jsonb_array_elements(_answers) WHERE (value->>'partIndex')::integer=pi AND (value->>'localIndex')::integer=i)<>1 THEN RAISE EXCEPTION 'إجابة مفقودة أو مكررة'; END IF;
st:=a->>'state'; chosen:=(a->>'answer')::integer;
IF st NOT IN ('marked','blank','multiple','uncertain') OR st IS NULL OR (st='marked' AND (chosen IS NULL OR chosen<0 OR chosen>=e.option_count)) OR (st<>'marked' AND chosen IS NOT NULL) THEN RAISE EXCEPTION 'قراءة غير صالحة'; END IF;
IF st IN ('multiple','uncertain') THEN needs_review:=true; END IF;
IF st='marked' AND chosen=(k->>'answer')::integer THEN section_score:=section_score+(k->>'points')::numeric; END IF;
max_score:=max_score+(k->>'points')::numeric;
END IF;
END LOOP;
scores:=scores||jsonb_build_array(jsonb_build_object('subject',p->>'subject','score',section_score,'maximum',max_score));
col:=col+ceil(n/20.0)::integer; pi:=pi+1;
END LOOP;
IF expected<>jsonb_array_length(_answers) THEN RAISE EXCEPTION 'عدد الإجابات غير مطابق للصفحة'; END IF;
INSERT INTO public.omr_scans(exam_id,student_id,page_index,image_path,answers,scores,status) VALUES(_exam,_student,_page,_path,_answers,scores,CASE WHEN needs_review THEN 'review' ELSE 'read' END) RETURNING id INTO result;
RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.omr_save_scan(uuid,uuid,integer,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.omr_save_scan(uuid,uuid,integer,text,jsonb) TO authenticated,service_role;
CREATE POLICY "OMR authorized files read" ON storage.objects FOR SELECT TO authenticated USING(bucket_id='omr-sheets' AND (select public.can_use_omr()));
CREATE POLICY "OMR own file upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='omr-sheets' AND (select public.can_use_omr()) AND (storage.foldername(name))[1]=(select auth.uid())::text AND owner_id=(select auth.uid())::text);
CREATE POLICY "OMR own orphan cleanup" ON storage.objects FOR DELETE TO authenticated USING(bucket_id='omr-sheets' AND (select public.can_use_omr()) AND owner_id=(select auth.uid())::text AND NOT EXISTS(SELECT 1 FROM public.omr_scans s WHERE s.image_path=name));