ALTER TABLE public.omr_scans ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'mcq' CHECK (kind IN ('mcq','essay'));
COMMENT ON COLUMN public.omr_scans.kind IS 'mcq = shading sheet row; essay = essay page row with handwritten-grade bubbles.';

ALTER TABLE public.omr_scans DROP CONSTRAINT omr_scans_status_check;
ALTER TABLE public.omr_scans ADD CONSTRAINT omr_scans_status_check CHECK (status IN ('read','review','reviewed'));

CREATE OR REPLACE FUNCTION public.omr_essay_scores(_essays jsonb, _marks jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q jsonb; m jsonb; i integer; n integer; t integer; u integer; h boolean; st text; grade numeric; mx numeric; total numeric:=0; max_total numeric:=0; needs boolean:=false; items jsonb:='[]';
BEGIN
IF jsonb_typeof(_essays)<>'array' OR jsonb_typeof(_marks)<>'array' THEN RAISE EXCEPTION 'بيانات درجات غير صالحة'; END IF;
n := jsonb_array_length(_essays);
FOR i IN 0..n-1 LOOP
  q := _essays->i; mx := COALESCE((q->>'points')::numeric,0); max_total := max_total + mx;
  SELECT value INTO m FROM jsonb_array_elements(_marks) WHERE (value->>'index')::integer = i;
  IF m IS NULL THEN RAISE EXCEPTION 'درجة السؤال المقالي مفقودة'; END IF;
  st := m->>'state';
  IF st IS NULL OR st NOT IN ('marked','blank','multiple','uncertain') THEN RAISE EXCEPTION 'حالة درجة غير صالحة'; END IF;
  t := COALESCE((m->>'tens')::integer,0); u := COALESCE((m->>'units')::integer,0); h := COALESCE((m->>'half')::boolean,false);
  IF t NOT BETWEEN 0 AND 9 OR u NOT BETWEEN 0 AND 9 THEN RAISE EXCEPTION 'رقم الدرجة غير صالح'; END IF;
  grade := CASE WHEN st='marked' THEN t*10 + u + (CASE WHEN h THEN 0.5 ELSE 0 END) ELSE 0 END;
  IF st<>'marked' OR grade > mx THEN needs := true; END IF;
  total := total + grade;
  items := items || jsonb_build_array(jsonb_build_object('index',i,'number',q->>'number','subject',q->>'subject','score',grade,'maximum',mx,'state',st,'tens',t,'units',u,'half',h));
END LOOP;
RETURN jsonb_build_object('items',items,'total',total,'maximum',max_total,'needs_review',needs);
END $$;

CREATE OR REPLACE FUNCTION public.omr_save_essay_scan(_exam uuid,_student uuid,_page integer,_path text,_marks jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.omr_exams; c jsonb; result uuid;
BEGIN
IF NOT public.can_use_omr() THEN RAISE EXCEPTION 'غير مصرح'; END IF;
SELECT * INTO e FROM public.omr_exams WHERE id=_exam FOR SHARE;
IF e.id IS NULL THEN RAISE EXCEPTION 'الاختبار غير موجود'; END IF;
IF NOT e.locked THEN RAISE EXCEPTION 'اقفل نموذج الإجابة قبل قراءة الأوراق'; END IF;
IF jsonb_array_length(e.essay_questions)=0 THEN RAISE EXCEPTION 'لا توجد أسئلة مقالية في هذا الاختبار'; END IF;
c := public.omr_essay_scores(e.essay_questions,_marks);
INSERT INTO public.omr_scans(exam_id,student_id,page_index,image_path,answers,scores,status,kind)
VALUES(_exam,_student,_page,_path,c->'items',jsonb_build_array(jsonb_build_object('subject','المقالي','score',(c->>'total')::numeric,'maximum',(c->>'maximum')::numeric)),
  CASE WHEN (c->>'needs_review')::boolean THEN 'review' ELSE 'read' END,'essay')
RETURNING id INTO result;
RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.omr_review_essay_scan(_scan uuid,_marks jsonb,_expected timestamptz) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.omr_scans; e public.omr_exams; c jsonb; stamp timestamptz:=clock_timestamp();
BEGIN
IF NOT public.can_use_omr() THEN RAISE EXCEPTION 'غير مصرح'; END IF;
SELECT * INTO s FROM public.omr_scans WHERE id=_scan FOR UPDATE;
IF s.id IS NULL THEN RAISE EXCEPTION 'الورقة غير موجودة'; END IF;
IF s.kind<>'essay' THEN RAISE EXCEPTION 'هذه ورقة تظليل وليست صفحة أسئلة مقالية'; END IF;
IF s.reviewed_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'عُدّلت الورقة من مستخدم آخر؛ حدّث الصفحة'; END IF;
SELECT * INTO e FROM public.omr_exams WHERE id=s.exam_id;
c := public.omr_essay_scores(e.essay_questions,_marks);
UPDATE public.omr_scans SET answers=c->'items', scores=jsonb_build_array(jsonb_build_object('subject','المقالي','score',(c->>'total')::numeric,'maximum',(c->>'maximum')::numeric)), status='reviewed', reviewed_by=auth.uid(), reviewed_at=stamp WHERE id=_scan;
RETURN stamp;
END $$;

REVOKE ALL ON FUNCTION public.omr_essay_scores(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.omr_save_essay_scan(uuid,uuid,integer,text,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.omr_review_essay_scan(uuid,jsonb,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.omr_save_essay_scan(uuid,uuid,integer,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.omr_review_essay_scan(uuid,jsonb,timestamptz) TO authenticated;

COMMENT ON FUNCTION public.omr_save_essay_scan(uuid,uuid,integer,text,jsonb) IS 'Stores one essay page: grade recomputed server-side from the saved essay questions.';
COMMENT ON FUNCTION public.omr_review_essay_scan(uuid,jsonb,timestamptz) IS 'Manual correction of one essay page grade with optimistic concurrency.';