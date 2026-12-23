-- لكل اختبار تطبيق مستقل بلقطة ثابتة؛ لا نغيّر الاختبار أو أي نتيجة سابقة في المنصة.
CREATE TABLE public.diagnostic_applications (
  id uuid PRIMARY KEY REFERENCES public.diagnostic_tests(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL,
  title text NOT NULL,
  subject text NOT NULL,
  grade smallint NOT NULL,
  academic_year smallint NOT NULL,
  methods text[] NOT NULL,
  questions jsonb NOT NULL,
  open boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX diagnostic_applications_owner_idx ON public.diagnostic_applications (created_by,created_at DESC);
GRANT SELECT ON public.diagnostic_applications TO authenticated;
GRANT ALL ON public.diagnostic_applications TO service_role;
ALTER TABLE public.diagnostic_applications ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.diag_can_apply(_test uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.diagnostic_tests t WHERE t.id=_test AND
   (public.diag_manage_all() OR t.created_by=auth.uid() OR (t.status='approved' AND _test=ANY(public.diag_my_test_ids()))))
$$;
REVOKE EXECUTE ON FUNCTION public.diag_can_apply(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.diag_can_apply(uuid) TO authenticated,service_role;
CREATE POLICY "diagnostic application read" ON public.diagnostic_applications FOR SELECT TO authenticated USING ((select public.diag_can_apply(id)));

CREATE TABLE public.diagnostic_application_students (
  application_id uuid NOT NULL REFERENCES public.diagnostic_applications(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL,
  name text NOT NULL,
  section text NOT NULL,
  token_hash text,
  PRIMARY KEY (application_id,student_id)
);
CREATE INDEX diagnostic_application_token_idx ON public.diagnostic_application_students (token_hash) WHERE token_hash IS NOT NULL;
GRANT ALL ON public.diagnostic_application_students TO service_role;
ALTER TABLE public.diagnostic_application_students ENABLE ROW LEVEL SECURITY;
-- لا تُعرض الأسماء أو الأرقام الخاصة في جدول عام؛ المعلم يقرأ كشف فصوله من دالة محمية.
CREATE TABLE public.diagnostic_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL,
  student_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('paper','electronic','manual')),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  pages integer[] NOT NULL DEFAULT '{}',
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id,student_id),
  FOREIGN KEY (application_id,student_id) REFERENCES public.diagnostic_application_students(application_id,student_id) ON DELETE RESTRICT
);
CREATE INDEX diagnostic_attempts_student_idx ON public.diagnostic_attempts (student_id);
GRANT ALL ON public.diagnostic_attempts TO service_role;
ALTER TABLE public.diagnostic_attempts ENABLE ROW LEVEL SECURITY;

-- المعلم يرى فصوله وحدها حتى إذا أنشأ الوكيل الاختبار لعدة فصول.
CREATE OR REPLACE FUNCTION public.diag_student_access(_test uuid,_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.diagnostic_application_students s JOIN public.diagnostic_tests t ON t.id=s.application_id
 WHERE s.application_id=_test AND s.student_id=_student AND (public.diag_manage_all() OR EXISTS
 (SELECT 1 FROM public.diag_my_scopes() m WHERE m.list_id=t.list_id AND m.grade=t.grade AND m.section=s.section)))
$$;
REVOKE EXECUTE ON FUNCTION public.diag_student_access(uuid,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.diag_student_access(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.prepare_diagnostic_application(_test uuid,_methods text[],_config jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t record; q record; cfg jsonb; qs jsonb:='[]'; opts jsonb; correct int; typ text; os jsonb; n int;
BEGIN
 IF NOT public.diag_can_apply(_test) THEN RAISE EXCEPTION 'لا يحق لك تطبيق هذا الاختبار' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM public.diagnostic_tests WHERE id=_test FOR UPDATE;
 IF t.status<>'approved' THEN RAISE EXCEPTION 'اعتمد الاختبار أولًا' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.diagnostic_applications WHERE id=_test) THEN RAISE EXCEPTION 'التطبيق جاهز بالفعل؛ لا تُغيّر الأسئلة بعد بدء الإجابات' USING ERRCODE='40001'; END IF;
 IF _methods IS NULL OR cardinality(_methods)=0 OR EXISTS(SELECT 1 FROM unnest(_methods) m WHERE m NOT IN ('paper','electronic','manual')) THEN RAISE EXCEPTION 'اختر طرق الإجابة' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(_config)<>'array' THEN RAISE EXCEPTION 'إعداد الأسئلة غير صحيح' USING ERRCODE='22023'; END IF;
 FOR q IN SELECT * FROM public.diagnostic_test_questions WHERE test_id=_test ORDER BY sort,id LOOP
   SELECT value INTO cfg FROM jsonb_array_elements(_config) WHERE value->>'id'=q.id::text;
   typ:=coalesce(cfg->>'type','essay');
   IF typ NOT IN ('choice','truefalse','essay') THEN RAISE EXCEPTION 'اختر طريقة تصحيح كل سؤال' USING ERRCODE='22023'; END IF;
   opts:=CASE WHEN typ='essay' THEN '[]'::jsonb ELSE cfg->'options' END;
   correct:=NULL;
   IF typ<>'essay' THEN
     IF jsonb_typeof(opts)<>'array' OR jsonb_array_length(opts)<2 OR jsonb_array_length(opts)>5 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(opts) o WHERE btrim(o)='' OR length(o)>500) THEN RAISE EXCEPTION 'الموضوعي يحتاج خيارين إلى خمسة خيارات' USING ERRCODE='22023'; END IF;
     IF coalesce(cfg->>'correct','') !~ '^[0-4]$' THEN RAISE EXCEPTION 'حدد الإجابة الصحيحة لكل سؤال موضوعي' USING ERRCODE='22023'; END IF;
     correct:=(cfg->>'correct')::int;
     IF correct>=jsonb_array_length(opts) THEN RAISE EXCEPTION 'الإجابة الصحيحة ليست ضمن الخيارات' USING ERRCODE='22023'; END IF;
   END IF;
   SELECT jsonb_agg(jsonb_build_object('id',o.outcome_id,'prior',o.prior,'number',lo.number,'text',lo.text) ORDER BY o.outcome_id,o.prior) INTO os FROM public.diagnostic_question_outcomes o JOIN public.learning_outcomes lo ON lo.id=o.outcome_id WHERE o.question_id=q.id;
   IF os IS NULL THEN RAISE EXCEPTION 'سؤال غير مربوط بناتج' USING ERRCODE='22023'; END IF;
   qs:=qs||jsonb_build_array(jsonb_build_object('id',q.id,'text',q.text,'marks',q.marks,'type',typ,'options',opts,'correct',correct,'bank_id',q.bank_id,'outcomes',os));
 END LOOP;
 IF jsonb_array_length(qs)=0 THEN RAISE EXCEPTION 'الاختبار بلا أسئلة' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO n FROM jsonb_array_elements(qs) v WHERE v->>'type'<>'essay';
 IF 'paper'=ANY(_methods) AND n>60 THEN RAISE EXCEPTION 'OMR يدعم حتى ٦٠ سؤالًا موضوعيًا؛ اختر الإلكتروني أو اليدوي لهذا الاختبار' USING ERRCODE='22023'; END IF;
 INSERT INTO public.diagnostic_applications(id,created_by,title,subject,grade,academic_year,methods,questions)
 VALUES(_test,auth.uid(),t.title,(SELECT subject FROM public.learning_outcome_lists WHERE id=t.list_id),t.grade,t.academic_year,_methods,qs);
 INSERT INTO public.diagnostic_application_students(application_id,student_id,name,section)
 SELECT _test,c.id,c.student_name,btrim(split_part(c.grade,'/',2)) FROM public.communication_contacts c WHERE c.category='parent' AND btrim(coalesce(c.student_name,''))<>''
 AND public.diag_grade_no(split_part(c.grade,'/',1))=t.grade AND btrim(split_part(c.grade,'/',2))=ANY(t.sections);
 IF NOT EXISTS(SELECT 1 FROM public.diagnostic_application_students WHERE application_id=_test) THEN RAISE EXCEPTION 'لا يوجد طلاب للفصول المستهدفة في إدارة الطلاب' USING ERRCODE='22023'; END IF;
 RETURN _test;
END $$;
REVOKE EXECUTE ON FUNCTION public.prepare_diagnostic_application(uuid,text[],jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.prepare_diagnostic_application(uuid,text[],jsonb) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.diagnostic_application_detail(_test uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE a record;
BEGIN
 IF NOT public.diag_can_apply(_test) THEN RAISE EXCEPTION 'الاختبار لا يظهر لك' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=_test;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('application',to_jsonb(a),'students',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.student_id,'name',s.name,'section',s.section,'attempt',
 (SELECT to_jsonb(at) FROM public.diagnostic_attempts at WHERE at.application_id=s.application_id AND at.student_id=s.student_id)) ORDER BY s.section,s.name,s.student_id)
 FROM public.diagnostic_application_students s WHERE s.application_id=_test AND public.diag_student_access(_test,s.student_id)),'[]'::jsonb));
END $$;
REVOKE EXECUTE ON FUNCTION public.diagnostic_application_detail(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.diagnostic_application_detail(uuid) TO authenticated,service_role;

-- تصحيح الموضوعي على الخادم فقط؛ المقالية تبقى بلا درجة حتى يرصدها المعلم.
CREATE OR REPLACE FUNCTION public.diag_score_answers(_questions jsonb,_answers jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE q jsonb; ans jsonb; scores jsonb:='{}'; n int;
BEGIN
 IF jsonb_typeof(_answers)<>'object' THEN RAISE EXCEPTION 'الإجابات غير صحيحة' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(_answers) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_questions) q WHERE q->>'id'=k)) THEN RAISE EXCEPTION 'إجابة لسؤال غير موجود' USING ERRCODE='22023'; END IF;
 FOR q IN SELECT value FROM jsonb_array_elements(_questions) LOOP
   ans:=_answers->(q->>'id');
   IF q->>'type'='essay' THEN
     IF ans IS NOT NULL AND jsonb_typeof(ans)<>'null' AND (jsonb_typeof(ans)<>'string' OR length(ans#>>'{}')>4000) THEN RAISE EXCEPTION 'إجابة المقالي غير صحيحة' USING ERRCODE='22023'; END IF;
     scores:=scores||jsonb_build_object(q->>'id',NULL);
   ELSE
     IF ans IS NULL OR jsonb_typeof(ans)='null' THEN scores:=scores||jsonb_build_object(q->>'id',0);
     ELSE
       IF jsonb_typeof(ans)<>'number' OR (ans#>>'{}')!~'^[0-4]$' THEN RAISE EXCEPTION 'اختيار غير صحيح' USING ERRCODE='22023'; END IF;
       n:=(ans#>>'{}')::int;
       IF n>=jsonb_array_length(q->'options') THEN RAISE EXCEPTION 'الخيار غير موجود' USING ERRCODE='22023'; END IF;
       scores:=scores||jsonb_build_object(q->>'id',CASE WHEN n=(q->>'correct')::int THEN (q->>'marks')::numeric ELSE 0 END);
     END IF;
   END IF;
 END LOOP;
 RETURN scores;
END $$;
REVOKE EXECUTE ON FUNCTION public.diag_score_answers(jsonb,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.diag_score_answers(jsonb,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.save_diagnostic_marks(_test uuid,_student uuid,_expected int,_scores jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record; at record; q jsonb; n numeric; v_scores jsonb:='{}'; result uuid;
BEGIN
 IF NOT public.diag_student_access(_test,_student) THEN RAISE EXCEPTION 'هذا الطالب ليس ضمن فصولك' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=_test FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test::text||_student::text,0));
 SELECT * INTO at FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=_student FOR UPDATE;
 IF FOUND AND (at.version<>coalesce(_expected,0)) THEN RAISE EXCEPTION 'لهذا الطالب إجابة سابقة؛ افتحها أو احذفها قبل رصد إجابة أخرى' USING ERRCODE='40001'; END IF;
 IF at.id IS NULL AND NOT 'manual'=ANY(a.methods) THEN RAISE EXCEPTION 'الرصد اليدوي غير مفعّل لهذا الاختبار' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(_scores)<>'object' THEN RAISE EXCEPTION 'الدرجات غير صحيحة' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(_scores) k WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(a.questions) q WHERE q->>'id'=k)) THEN RAISE EXCEPTION 'درجة لسؤال غير موجود' USING ERRCODE='22023'; END IF;
 FOR q IN SELECT value FROM jsonb_array_elements(a.questions) LOOP
   IF _scores->(q->>'id') IS NULL OR jsonb_typeof(_scores->(q->>'id'))='null' THEN n:=NULL;
   ELSE
     IF jsonb_typeof(_scores->(q->>'id'))<>'number' THEN RAISE EXCEPTION 'الدرجة غير صحيحة' USING ERRCODE='22023'; END IF;
     n:=(_scores->>(q->>'id'))::numeric;
     IF n<0 OR n>(q->>'marks')::numeric OR n<>round(n,2) THEN RAISE EXCEPTION 'الدرجة يجب أن تكون بين صفر ودرجة السؤال' USING ERRCODE='22023'; END IF;
   END IF;
   v_scores:=v_scores||jsonb_build_object(q->>'id',n);
 END LOOP;
 IF at.id IS NULL THEN
 INSERT INTO public.diagnostic_attempts(application_id,student_id,method,scores) VALUES(_test,_student,'manual',v_scores) RETURNING id INTO result;
 ELSE
 UPDATE public.diagnostic_attempts SET scores=v_scores,version=version+1,updated_at=now() WHERE id=at.id RETURNING id INTO result;
 END IF;
 RETURN result;
END $$;
-- استبعاد التباس اسم متغير الدرجات مع العمود.
REVOKE EXECUTE ON FUNCTION public.save_diagnostic_marks(uuid,uuid,int,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_diagnostic_marks(uuid,uuid,int,jsonb) TO authenticated,service_role;

-- الورقي يستخدم محرك OMR نفسه، ثم تحفظ درجات السؤال في السجل الموحد. الصفحات تتمّم الإجابة نفسها، لا إجابة ثانية.
CREATE OR REPLACE FUNCTION public.save_diagnostic_paper(_test uuid,_student uuid,_page int,_answers jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record; at record; q jsonb; x jsonb; all_answers jsonb; v_scores jsonb; result uuid; i int:=0; expected int:=0; n int; pages int[];
BEGIN
 IF NOT public.diag_student_access(_test,_student) THEN RAISE EXCEPTION 'هذا الطالب ليس ضمن فصولك' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=_test FOR SHARE;
 IF NOT 'paper'=ANY(a.methods) THEN RAISE EXCEPTION 'الورقي غير مفعّل لهذا الاختبار' USING ERRCODE='22023'; END IF;
 IF _page IS NULL OR _page<0 OR jsonb_typeof(_answers)<>'array' THEN RAISE EXCEPTION 'بيانات القراءة غير صحيحة' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test::text||_student::text,0));
 SELECT * INTO at FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=_student FOR UPDATE;
 IF FOUND AND (at.method<>'paper' OR _page=ANY(at.pages)) THEN RAISE EXCEPTION 'للطالب إجابة سابقة؛ احذفها قبل إعادة الإجابة بطريقة أخرى' USING ERRCODE='23505'; END IF;
 all_answers:=coalesce(at.answers,'{}');
 FOR q IN SELECT value FROM jsonb_array_elements(a.questions) WHERE value->>'type'<>'essay' LOOP
   IF i/60=_page THEN
     expected:=expected+1;
     IF (SELECT count(*) FROM jsonb_array_elements(_answers) z WHERE z->>'id'=q->>'id')<>1 THEN RAISE EXCEPTION 'قراءة السؤال مفقودة أو مكررة' USING ERRCODE='22023'; END IF;
     SELECT value INTO x FROM jsonb_array_elements(_answers) WHERE value->>'id'=q->>'id';
     IF coalesce(x->>'state','') NOT IN ('marked','blank') THEN RAISE EXCEPTION 'توجد قراءة غير واضحة؛ راجعها قبل الحفظ' USING ERRCODE='22023'; END IF;
     all_answers:=all_answers||jsonb_build_object(q->>'id',x->'answer');
   END IF;
   i:=i+1;
 END LOOP;
 IF expected=0 OR expected<>jsonb_array_length(_answers) THEN RAISE EXCEPTION 'صفحة لا تطابق الاختبار' USING ERRCODE='22023'; END IF;
 v_scores:=public.diag_score_answers(a.questions,all_answers);
 -- الأسئلة التي لم تُمسح بعد ليست صفرًا؛ تُترك بلا درجة.
 FOR q IN SELECT value FROM jsonb_array_elements(a.questions) LOOP
   IF NOT all_answers ? (q->>'id') THEN v_scores:=jsonb_set(v_scores,ARRAY[q->>'id'],'null'); END IF;
   IF q->>'type'='essay' AND at.id IS NOT NULL THEN v_scores:=jsonb_set(v_scores,ARRAY[q->>'id'],coalesce(at.scores->(q->>'id'),'null')); END IF;
 END LOOP;
 pages:=array_append(coalesce(at.pages,'{}'),_page);
 IF at.id IS NULL THEN INSERT INTO public.diagnostic_attempts(application_id,student_id,method,answers,scores,pages) VALUES(_test,_student,'paper',all_answers,v_scores,pages) RETURNING id INTO result;
 ELSE UPDATE public.diagnostic_attempts SET answers=all_answers,scores=v_scores,pages=pages,version=version+1,updated_at=now() WHERE id=at.id RETURNING id INTO result; END IF;
 RETURN result;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_diagnostic_paper(uuid,uuid,int,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_diagnostic_paper(uuid,uuid,int,jsonb) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.delete_diagnostic_attempt(_test uuid,_student uuid,_expected int) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE at record;
BEGIN
 IF NOT public.diag_student_access(_test,_student) THEN RAISE EXCEPTION 'هذا الطالب ليس ضمن فصولك' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test::text||_student::text,0));
 SELECT * INTO at FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=_student FOR UPDATE;
 IF NOT FOUND OR at.version<>coalesce(_expected,0) THEN RAISE EXCEPTION 'تغيّرت الإجابة؛ حدّث الصفحة' USING ERRCODE='40001'; END IF;
 DELETE FROM public.diagnostic_attempts WHERE id=at.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_diagnostic_attempt(uuid,uuid,int) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.delete_diagnostic_attempt(uuid,uuid,int) TO authenticated,service_role;

-- رموز المشاركة تُولد على الخادم، ويُحفظ تجزئتها فقط. لا تسمح معرفة رابط الاختبار وحده بعرض الأسماء أو الأسئلة.
CREATE OR REPLACE FUNCTION public.set_diagnostic_student_token(_test uuid,_student uuid,_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.diag_student_access(_test,_student) THEN RAISE EXCEPTION 'هذا الطالب ليس ضمن فصولك' USING ERRCODE='42501'; END IF;
 IF _hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'رقم مشاركة غير صحيح'; END IF;
 UPDATE public.diagnostic_application_students SET token_hash=_hash WHERE application_id=_test AND student_id=_student;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_diagnostic_student_token(uuid,uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.set_diagnostic_student_token(uuid,uuid,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.diagnostic_student_test(_test uuid,_hash text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE s record; a record; at record; qs jsonb;
BEGIN
 SELECT * INTO s FROM public.diagnostic_application_students WHERE application_id=_test AND token_hash=_hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'رقم المشاركة غير صحيح' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=_test;
 IF NOT a.open OR NOT 'electronic'=ANY(a.methods) THEN RAISE EXCEPTION 'الاختبار الإلكتروني مغلق' USING ERRCODE='22023'; END IF;
 SELECT * INTO at FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=s.student_id;
 -- لا مفاتيح إجابة ولا معرّفات طلاب آخرين في الرد.
 SELECT jsonb_agg(q-'correct'-'bank_id'-'outcomes') INTO qs FROM jsonb_array_elements(a.questions) q;
 RETURN jsonb_build_object('title',a.title,'subject',a.subject,'name',s.name,'grade',a.grade,'questions',qs,'answered',at.id IS NOT NULL,
 'result',CASE WHEN at.id IS NULL THEN NULL ELSE jsonb_build_object('method',at.method,'scores',at.scores) END);
END $$;
REVOKE EXECUTE ON FUNCTION public.diagnostic_student_test(uuid,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.diagnostic_student_test(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_diagnostic_student(_test uuid,_hash text,_answers jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s record; a record; v_scores jsonb;
BEGIN
 SELECT * INTO s FROM public.diagnostic_application_students WHERE application_id=_test AND token_hash=_hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'رقم المشاركة غير صحيح' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.diagnostic_applications WHERE id=_test FOR SHARE;
 IF NOT a.open OR NOT 'electronic'=ANY(a.methods) THEN RAISE EXCEPTION 'الاختبار الإلكتروني مغلق' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test::text||s.student_id::text,0));
 IF EXISTS(SELECT 1 FROM public.diagnostic_attempts WHERE application_id=_test AND student_id=s.student_id) THEN RAISE EXCEPTION 'لديك إجابة سابقة؛ لا تُقبل إجابة ثانية إلا بعد أن يحذفها المعلم' USING ERRCODE='23505'; END IF;
 v_scores:=public.diag_score_answers(a.questions,_answers);
 INSERT INTO public.diagnostic_attempts(application_id,student_id,method,answers,scores) VALUES(_test,s.student_id,'electronic',_answers,v_scores);
 RETURN jsonb_build_object('scores',v_scores);
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_diagnostic_student(uuid,text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_diagnostic_student(uuid,text,jsonb) TO service_role;

-- إحصائية كل نسخة من سؤال البنك؛ عدد الاستخدامات في الاختبارات، والمقاس من إجابات مكتملة فقط.
CREATE OR REPLACE FUNCTION public.question_bank_statistics(_list uuid,_grade int) RETURNS TABLE(bank_id uuid,uses bigint,answers bigint,correct bigint,rate numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH access AS (SELECT auth.uid() IS NOT NULL AND (public.diag_manage_all() OR _list=ANY(public.diag_my_list_ids())) ok),
 use_counts AS (SELECT q.bank_id,count(DISTINCT q.test_id) n FROM public.diagnostic_test_questions q JOIN public.question_bank b ON b.id=q.bank_id WHERE b.list_id=_list AND (_grade<1 OR b.grade=_grade) GROUP BY q.bank_id),
 measured AS (SELECT (q->>'bank_id')::uuid bid,count(*) n,count(*) FILTER(WHERE (at.scores->>(q->>'id'))::numeric=(q->>'marks')::numeric) c
 FROM public.diagnostic_applications a JOIN public.diagnostic_tests t ON t.id=a.id JOIN public.diagnostic_attempts at ON at.application_id=a.id,
 LATERAL jsonb_array_elements(a.questions) q WHERE t.list_id=_list AND (_grade<1 OR a.grade=_grade) AND q->>'bank_id' IS NOT NULL
 AND at.scores->(q->>'id') IS NOT NULL AND jsonb_typeof(at.scores->(q->>'id'))='number' GROUP BY 1)
 SELECT b.id,coalesce(u.n,0),coalesce(m.n,0),coalesce(m.c,0),CASE WHEN m.n>0 THEN round(m.c*100.0/m.n,1) ELSE NULL END
 FROM public.question_bank b CROSS JOIN access ac LEFT JOIN use_counts u ON u.bank_id=b.id LEFT JOIN measured m ON m.bid=b.id
 WHERE ac.ok AND b.list_id=_list AND (_grade<1 OR b.grade=_grade)
$$;
REVOKE EXECUTE ON FUNCTION public.question_bank_statistics(uuid,int) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.question_bank_statistics(uuid,int) TO authenticated,service_role;

-- بعد تطبيق الاختبار لا يُفتح أو يُحذف؛ تُنشأ نسخة جديدة للتعديل حتى لا تنقطع روابط الإجابات.
CREATE OR REPLACE FUNCTION public.diag_applied_test_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.diagnostic_applications WHERE id=OLD.id) THEN
   IF TG_OP='DELETE' OR NEW.status<>'approved' THEN RAISE EXCEPTION 'هذا الاختبار مطبّق؛ انسخه لإنشاء اختبار جديد ولا تغيّر نتائجه السابقة' USING ERRCODE='22023'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER diag_applied_test_guard BEFORE DELETE OR UPDATE OF status ON public.diagnostic_tests FOR EACH ROW EXECUTE FUNCTION public.diag_applied_test_guard();
