CREATE OR REPLACE FUNCTION public.diag_subject_key(_t text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN public.asg_norm(_t) IN ('لغتي', 'لغتيجميله', 'لغتيخالده') THEN 'لغهعربيه' ELSE public.asg_norm(_t) END
$$;

CREATE OR REPLACE FUNCTION public.diag_subject_match(_a text, _b text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT a <> '' AND b <> '' AND (a = b OR (length(a) >= 5 AND left(b, length(a)) = a) OR (length(b) >= 5 AND left(a, length(b)) = b))
  FROM (SELECT public.diag_subject_key(_a) a, public.diag_subject_key(_b) b) k
$$;

CREATE OR REPLACE FUNCTION public.diag_grade_no(_t text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN coalesce(_t, '') ~ '(متوسط|ثانوي)' THEN NULL
    WHEN _t ~ '(الأول|الاول)' OR btrim(_t) = '1' THEN 1
    WHEN _t ~ 'الثاني' OR btrim(_t) = '2' THEN 2
    WHEN _t ~ 'الثالث' OR btrim(_t) = '3' THEN 3
    WHEN _t ~ 'الرابع' OR btrim(_t) = '4' THEN 4
    WHEN _t ~ 'الخامس' OR btrim(_t) = '5' THEN 5
    WHEN _t ~ 'السادس' OR btrim(_t) = '6' THEN 6
  END
$$;

-- المدير والوكيل ولجنة التحصيل الدراسي: أي مادة وصف.
CREATE OR REPLACE FUNCTION public.diag_manage_all() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (public.can_manage_learning_outcomes() OR 'achievement' = ANY (public.my_committee_codes()))
$$;

-- مواد المعلم وصفوفه وفصوله من إسناد الحصص.
CREATE OR REPLACE FUNCTION public.diag_my_scopes() RETURNS TABLE (list_id uuid, grade integer, section text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT l.id, public.diag_grade_no(a.grade), btrim(a.section)
  FROM public.teacher_assignments a JOIN public.learning_outcome_lists l ON public.diag_subject_match(a.subject, l.subject)
  WHERE a.teacher_id = ANY (public.my_teacher_ids()) AND public.diag_grade_no(a.grade) IS NOT NULL AND btrim(coalesce(a.section, '')) <> ''
$$;

CREATE TABLE public.diagnostic_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.learning_outcome_lists(id) ON DELETE RESTRICT,
  grade smallint NOT NULL CHECK (grade BETWEEN 1 AND 6),
  sections text[] NOT NULL CHECK (cardinality(sections) > 0),
  kind text NOT NULL CHECK (kind IN ('diagnostic', 'judgment', 'remeasure')),
  occasion text NOT NULL DEFAULT '' CHECK (occasion IN ('', 'term_start', 'unit_start', 'unit_end', 'period_end')),
  title text NOT NULL CHECK (btrim(title) <> ''),
  include_previous boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX diagnostic_tests_list_idx ON public.diagnostic_tests (list_id, grade);
CREATE INDEX diagnostic_tests_owner_idx ON public.diagnostic_tests (created_by, updated_at DESC);
GRANT SELECT ON public.diagnostic_tests TO authenticated;
GRANT ALL ON public.diagnostic_tests TO service_role;
ALTER TABLE public.diagnostic_tests ENABLE ROW LEVEL SECURITY;

-- الاختبارات المعتمدة التي تستهدف فصلًا يدرّسه المعلم في المادة نفسها.
CREATE OR REPLACE FUNCTION public.diag_my_test_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(t.id), '{}') FROM public.diagnostic_tests t
  WHERE t.status = 'approved' AND EXISTS (SELECT 1 FROM public.diag_my_scopes() s WHERE s.list_id = t.list_id AND s.grade = t.grade AND s.section = ANY (t.sections))
$$;

REVOKE EXECUTE ON FUNCTION public.diag_manage_all(), public.diag_my_scopes(), public.diag_my_test_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.diag_manage_all(), public.diag_my_scopes(), public.diag_my_test_ids() TO authenticated, service_role;

CREATE POLICY "diagnostic tests read" ON public.diagnostic_tests FOR SELECT TO authenticated
  USING ((SELECT public.diag_manage_all()) OR created_by = (SELECT auth.uid()) OR (status = 'approved' AND id = ANY ((SELECT public.diag_my_test_ids())::uuid[])));

CREATE TABLE public.diagnostic_test_lessons (
  test_id uuid NOT NULL REFERENCES public.diagnostic_tests(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.textbook_lessons(id) ON DELETE RESTRICT,
  PRIMARY KEY (test_id, lesson_id)
);
CREATE INDEX diagnostic_test_lessons_lesson_idx ON public.diagnostic_test_lessons (lesson_id);
GRANT SELECT ON public.diagnostic_test_lessons TO authenticated;
GRANT ALL ON public.diagnostic_test_lessons TO service_role;
ALTER TABLE public.diagnostic_test_lessons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "diagnostic test lessons read" ON public.diagnostic_test_lessons FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.diagnostic_tests t WHERE t.id = test_id));

CREATE TABLE public.diagnostic_test_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.diagnostic_tests(id) ON DELETE CASCADE,
  sort integer NOT NULL DEFAULT 0,
  text text NOT NULL CHECK (btrim(text) <> ''),
  marks numeric(7,2) NOT NULL CHECK (marks > 0)
);
CREATE INDEX diagnostic_test_questions_test_idx ON public.diagnostic_test_questions (test_id, sort);
GRANT SELECT ON public.diagnostic_test_questions TO authenticated;
GRANT ALL ON public.diagnostic_test_questions TO service_role;
ALTER TABLE public.diagnostic_test_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "diagnostic test questions read" ON public.diagnostic_test_questions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.diagnostic_tests t WHERE t.id = test_id));

-- prior = الناتج كما دُرس في الصف السابق (للتشخيص فقط)؛ درجة السؤال تُقسم على صفوف هذا الجدول.
CREATE TABLE public.diagnostic_question_outcomes (
  question_id uuid NOT NULL REFERENCES public.diagnostic_test_questions(id) ON DELETE CASCADE,
  outcome_id uuid NOT NULL REFERENCES public.learning_outcomes(id) ON DELETE RESTRICT,
  prior boolean NOT NULL DEFAULT false,
  PRIMARY KEY (question_id, outcome_id, prior)
);
CREATE INDEX diagnostic_question_outcomes_outcome_idx ON public.diagnostic_question_outcomes (outcome_id);
GRANT SELECT ON public.diagnostic_question_outcomes TO authenticated;
GRANT ALL ON public.diagnostic_question_outcomes TO service_role;
ALTER TABLE public.diagnostic_question_outcomes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "diagnostic question outcomes read" ON public.diagnostic_question_outcomes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.diagnostic_test_questions q WHERE q.id = question_id));

CREATE OR REPLACE FUNCTION public.diagnostic_test_context() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'manage_all', public.diag_manage_all(),
    'user_id', auth.uid(),
    'classes', CASE WHEN public.diag_manage_all() THEN coalesce((SELECT jsonb_agg(jsonb_build_object('grade', g, 'sections', secs) ORDER BY g)
      FROM (SELECT public.diag_grade_no(c.grade) g, array_agg(DISTINCT btrim(c.section) ORDER BY btrim(c.section)) secs FROM public.classes c
            WHERE public.diag_grade_no(c.grade) IS NOT NULL AND btrim(coalesce(c.section, '')) <> '' GROUP BY 1) x), '[]'::jsonb) ELSE '[]'::jsonb END,
    'scopes', coalesce((SELECT jsonb_agg(jsonb_build_object('list_id', s.list_id, 'grade', s.grade, 'sections', s.secs) ORDER BY s.grade)
      FROM (SELECT list_id, grade, array_agg(DISTINCT section ORDER BY section) secs FROM public.diag_my_scopes() GROUP BY 1, 2) s), '[]'::jsonb))
$$;
REVOKE EXECUTE ON FUNCTION public.diagnostic_test_context() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.diagnostic_test_context() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.diagnostic_test_detail(_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; own boolean;
BEGIN
  SELECT * INTO t FROM public.diagnostic_tests WHERE id = _id;
  own := FOUND AND (public.diag_manage_all() OR t.created_by = auth.uid());
  IF NOT FOUND OR NOT (own OR (t.status = 'approved' AND _id = ANY (public.diag_my_test_ids()))) THEN
    RAISE EXCEPTION 'الاختبار غير موجود أو لا يظهر لك' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object(
    'test', jsonb_build_object('id', t.id, 'title', t.title, 'kind', t.kind, 'occasion', t.occasion, 'list_id', t.list_id,
      'subject', (SELECT subject FROM public.learning_outcome_lists WHERE id = t.list_id), 'grade', t.grade, 'sections', to_jsonb(t.sections),
      'include_previous', t.include_previous, 'status', t.status, 'version', t.version, 'approved_at', t.approved_at, 'can_edit', own),
    'teachers', CASE WHEN own THEN coalesce((SELECT jsonb_agg(DISTINCT te.full_name) FROM public.teacher_assignments a JOIN public.teachers te ON te.id = a.teacher_id
      WHERE public.diag_grade_no(a.grade) = t.grade AND btrim(a.section) = ANY (t.sections)
        AND public.diag_subject_match(a.subject, (SELECT subject FROM public.learning_outcome_lists WHERE id = t.list_id))), '[]'::jsonb) ELSE '[]'::jsonb END,
    'lessons', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'unit', l.unit, 'title', l.title, 'sort', l.sort, 'active', l.active) ORDER BY l.sort, l.id)
      FROM public.diagnostic_test_lessons tl JOIN public.textbook_lessons l ON l.id = tl.lesson_id WHERE tl.test_id = _id), '[]'::jsonb),
    'questions', coalesce((SELECT jsonb_agg(jsonb_build_object('id', q.id, 'text', q.text, 'marks', q.marks,
        'outcomes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', qo.outcome_id, 'prior', qo.prior)) FROM public.diagnostic_question_outcomes qo WHERE qo.question_id = q.id), '[]'::jsonb)) ORDER BY q.sort, q.id)
      FROM public.diagnostic_test_questions q WHERE q.test_id = _id), '[]'::jsonb),
    'outcomes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'text', o.text, 'sort', o.sort, 'active', o.active,
        'depth', (SELECT g.depth FROM public.learning_outcome_grades g WHERE g.outcome_id = o.id AND g.grade = t.grade),
        'prior_depth', (SELECT g.depth FROM public.learning_outcome_grades g WHERE g.outcome_id = o.id AND g.grade = t.grade - 1)) ORDER BY o.sort, o.id)
      FROM public.learning_outcomes o WHERE o.id IN (
        SELECT ol.outcome_id FROM public.learning_outcome_lessons ol JOIN public.diagnostic_test_lessons tl ON tl.lesson_id = ol.lesson_id WHERE tl.test_id = _id
        UNION SELECT qo.outcome_id FROM public.diagnostic_question_outcomes qo JOIN public.diagnostic_test_questions q ON q.id = qo.question_id WHERE q.test_id = _id)), '[]'::jsonb));
END $$;
REVOKE EXECUTE ON FUNCTION public.diagnostic_test_detail(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.diagnostic_test_detail(uuid) TO authenticated, service_role;

-- حفظ الاختبار كاملًا في معاملة واحدة: مادة واحدة وصف واحد، ودروس من كتاب ذلك الصف، وروابط الأسئلة بالنواتج الظاهرة فقط.
CREATE OR REPLACE FUNCTION public.save_diagnostic_test(_id uuid, _expected integer, _data jsonb, _approve boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; all_ok boolean := public.diag_manage_all(); me uuid := auth.uid();
  v_list uuid; v_grade int; v_kind text; v_occ text; v_title text; v_secs text[]; v_lessons uuid[]; v_prev boolean;
  q record; lk record; qid uuid; tid uuid; n_q int := 0; n_l int; v_text text; v_marks numeric; v_ver int;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE = '42501'; END IF;
  IF _data IS NULL OR jsonb_typeof(_data) <> 'object' THEN RAISE EXCEPTION 'بيانات الاختبار غير صحيحة' USING ERRCODE = '22023'; END IF;
  IF coalesce(_data->>'list_id', '') !~ '^[0-9a-fA-F-]{36}$' THEN RAISE EXCEPTION 'اختر المادة' USING ERRCODE = '22023'; END IF;
  IF coalesce(_data->>'grade', '') !~ '^[1-6]$' THEN RAISE EXCEPTION 'اختر الصف' USING ERRCODE = '22023'; END IF;
  v_list := (_data->>'list_id')::uuid; v_grade := (_data->>'grade')::int;
  v_kind := coalesce(_data->>'kind', ''); v_occ := coalesce(_data->>'occasion', '');
  v_title := regexp_replace(btrim(coalesce(_data->>'title', '')), '\s+', ' ', 'g');
  IF v_kind NOT IN ('diagnostic', 'judgment', 'remeasure') THEN RAISE EXCEPTION 'اختر نوع الاختبار' USING ERRCODE = '22023'; END IF;
  IF NOT ((v_kind = 'diagnostic' AND v_occ IN ('', 'term_start', 'unit_start')) OR (v_kind = 'judgment' AND v_occ IN ('', 'unit_end', 'period_end')) OR (v_kind = 'remeasure' AND v_occ = '')) THEN
    RAISE EXCEPTION 'توقيت الاختبار لا يناسب نوعه' USING ERRCODE = '22023';
  END IF;
  IF v_title = '' OR length(v_title) > 200 THEN RAISE EXCEPTION 'اكتب عنوان الاختبار (حتى ٢٠٠ حرف)' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(coalesce(_data->'sections', 'null')) <> 'array' OR jsonb_typeof(coalesce(_data->'lessons', 'null')) <> 'array' OR jsonb_typeof(coalesce(_data->'questions', 'null')) <> 'array' THEN
    RAISE EXCEPTION 'بيانات الاختبار غير صحيحة' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg(DISTINCT btrim(x) ORDER BY btrim(x)), '{}') INTO v_secs FROM jsonb_array_elements_text(_data->'sections') x WHERE btrim(x) <> '';
  IF cardinality(v_secs) = 0 OR cardinality(v_secs) > 30 THEN RAISE EXCEPTION 'اختر الفصول المستهدفة' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.learning_outcome_lists WHERE id = v_list AND approved_at IS NOT NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'لا توجد قائمة نواتج معتمدة لهذه المادة' USING ERRCODE = 'P0002'; END IF;
  IF all_ok THEN
    IF EXISTS (SELECT 1 FROM unnest(v_secs) s WHERE NOT EXISTS (SELECT 1 FROM public.classes c WHERE public.diag_grade_no(c.grade) = v_grade AND btrim(c.section) = s)) THEN
      RAISE EXCEPTION 'فصل غير موجود في هذا الصف' USING ERRCODE = '22023';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM unnest(v_secs) s WHERE NOT EXISTS (SELECT 1 FROM public.diag_my_scopes() m WHERE m.list_id = v_list AND m.grade = v_grade AND m.section = s)) THEN
    RAISE EXCEPTION 'تنشئ الاختبار لمادتك وفصولك فقط' USING ERRCODE = '42501';
  END IF;

  IF _id IS NOT NULL THEN
    SELECT * INTO t FROM public.diagnostic_tests WHERE id = _id FOR UPDATE;
    IF NOT FOUND OR NOT (all_ok OR t.created_by = me) THEN RAISE EXCEPTION 'الاختبار غير موجود أو لا يحق لك تعديله' USING ERRCODE = '42501'; END IF;
    IF t.status = 'approved' THEN RAISE EXCEPTION 'الاختبار معتمد؛ أعده إلى المسودة قبل التعديل' USING ERRCODE = '22023'; END IF;
    IF t.version <> coalesce(_expected, 0) THEN RAISE EXCEPTION 'تغيّر هذا الاختبار من جهاز آخر؛ حدّث الصفحة ثم أعد التعديل' USING ERRCODE = '40001'; END IF;
    tid := _id;
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(_data->'lessons') x WHERE x !~ '^[0-9a-fA-F-]{36}$') THEN RAISE EXCEPTION 'قائمة الدروس غير صحيحة' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT x::uuid), '{}') INTO v_lessons FROM jsonb_array_elements_text(_data->'lessons') x;
  IF cardinality(v_lessons) > 300 THEN RAISE EXCEPTION 'عدد الدروس أكبر من المسموح' USING ERRCODE = '22023'; END IF;
  SELECT count(*) INTO n_l FROM public.textbook_lessons l JOIN public.textbook_books b ON b.id = l.book_id
    WHERE l.id = ANY (v_lessons) AND b.list_id = v_list AND b.grade = v_grade
      AND (l.active OR EXISTS (SELECT 1 FROM public.diagnostic_test_lessons tl WHERE tl.test_id = tid AND tl.lesson_id = l.id));
  IF n_l <> cardinality(v_lessons) THEN RAISE EXCEPTION 'دروس الاختبار من كتاب المادة والصف نفسيهما فقط؛ لا تُخلط مواد أو صفوف مختلفة' USING ERRCODE = '22023'; END IF;
  v_prev := v_kind = 'diagnostic' AND v_grade > 1 AND coalesce(_data->>'include_previous', '') = 'true';
  IF jsonb_array_length(_data->'questions') > 200 THEN RAISE EXCEPTION 'عدد الأسئلة أكبر من المسموح' USING ERRCODE = '22023'; END IF;
  IF _approve AND (cardinality(v_lessons) = 0 OR jsonb_array_length(_data->'questions') = 0) THEN
    RAISE EXCEPTION 'لا يُعتمد الاختبار دون دروس وأسئلة' USING ERRCODE = '22023';
  END IF;

  IF tid IS NULL THEN
    INSERT INTO public.diagnostic_tests (list_id, grade, sections, kind, occasion, title, include_previous, created_by)
      VALUES (v_list, v_grade, v_secs, v_kind, v_occ, v_title, v_prev, me) RETURNING id, version INTO tid, v_ver;
  ELSE
    DELETE FROM public.diagnostic_test_questions WHERE test_id = tid;
    DELETE FROM public.diagnostic_test_lessons WHERE test_id = tid;
    UPDATE public.diagnostic_tests SET list_id = v_list, grade = v_grade, sections = v_secs, kind = v_kind, occasion = v_occ, title = v_title,
      include_previous = v_prev, version = version + 1, updated_at = now() WHERE id = tid RETURNING version INTO v_ver;
  END IF;
  INSERT INTO public.diagnostic_test_lessons (test_id, lesson_id) SELECT tid, x FROM unnest(v_lessons) x;

  FOR q IN SELECT ord::int AS ord, x FROM jsonb_array_elements(_data->'questions') WITH ORDINALITY e(x, ord) ORDER BY ord LOOP
    n_q := n_q + 1;
    v_text := btrim(coalesce(q.x->>'text', ''));
    IF v_text = '' OR length(v_text) > 4000 THEN RAISE EXCEPTION 'اكتب نص السؤال % (حتى ٤٠٠٠ حرف)', n_q USING ERRCODE = '22023'; END IF;
    IF coalesce(q.x->>'marks', '') !~ '^\d{1,4}(\.\d{1,2})?$' OR (q.x->>'marks')::numeric <= 0 THEN RAISE EXCEPTION 'حدد درجة صحيحة للسؤال %', n_q USING ERRCODE = '22023'; END IF;
    v_marks := (q.x->>'marks')::numeric;
    IF jsonb_typeof(coalesce(q.x->'outcomes', 'null')) <> 'array' OR jsonb_array_length(q.x->'outcomes') > 30 THEN RAISE EXCEPTION 'روابط السؤال % غير صحيحة', n_q USING ERRCODE = '22023'; END IF;
    IF _approve AND jsonb_array_length(q.x->'outcomes') = 0 THEN RAISE EXCEPTION 'لا يُعتمد الاختبار: السؤال % غير مربوط بناتج', n_q USING ERRCODE = '22023'; END IF;
    INSERT INTO public.diagnostic_test_questions (test_id, sort, text, marks) VALUES (tid, q.ord, v_text, v_marks) RETURNING id INTO qid;
    FOR lk IN SELECT DISTINCT o->>'id' AS id, coalesce(o->>'prior', '') = 'true' AS prior FROM jsonb_array_elements(q.x->'outcomes') o LOOP
      IF coalesce(lk.id, '') !~ '^[0-9a-fA-F-]{36}$' OR NOT EXISTS (
           SELECT 1 FROM public.learning_outcomes o JOIN public.learning_outcome_lessons ol ON ol.outcome_id = o.id
           WHERE o.id = lk.id::uuid AND o.list_id = v_list AND o.active AND ol.lesson_id = ANY (v_lessons))
         OR (lk.prior AND NOT (v_prev AND EXISTS (SELECT 1 FROM public.learning_outcome_grades g WHERE g.outcome_id = lk.id::uuid AND g.grade = v_grade - 1))) THEN
        RAISE EXCEPTION 'السؤال % مربوط بناتج غير ظاهر لهذا الاختبار', n_q USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.diagnostic_question_outcomes (question_id, outcome_id, prior) VALUES (qid, lk.id::uuid, lk.prior);
    END LOOP;
  END LOOP;

  IF _approve THEN
    UPDATE public.diagnostic_tests SET status = 'approved', approved_by = me, approved_at = now() WHERE id = tid;
  END IF;
  RETURN jsonb_build_object('id', tid, 'version', v_ver, 'status', CASE WHEN _approve THEN 'approved' ELSE 'draft' END);
END $$;
REVOKE EXECUTE ON FUNCTION public.save_diagnostic_test(uuid, integer, jsonb, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_diagnostic_test(uuid, integer, jsonb, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reopen_diagnostic_test(_id uuid, _expected integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; v int;
BEGIN
  SELECT * INTO t FROM public.diagnostic_tests WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (public.diag_manage_all() OR t.created_by = auth.uid()) THEN RAISE EXCEPTION 'الاختبار غير موجود أو لا يحق لك تعديله' USING ERRCODE = '42501'; END IF;
  IF t.version <> coalesce(_expected, 0) THEN RAISE EXCEPTION 'تغيّر هذا الاختبار من جهاز آخر؛ حدّث الصفحة' USING ERRCODE = '40001'; END IF;
  IF t.status <> 'approved' THEN RAISE EXCEPTION 'الاختبار ليس معتمدًا' USING ERRCODE = '22023'; END IF;
  UPDATE public.diagnostic_tests SET status = 'draft', approved_by = NULL, approved_at = NULL, version = version + 1, updated_at = now() WHERE id = _id RETURNING version INTO v;
  RETURN v;
END $$;
REVOKE EXECUTE ON FUNCTION public.reopen_diagnostic_test(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reopen_diagnostic_test(uuid, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_diagnostic_test(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record;
BEGIN
  SELECT * INTO t FROM public.diagnostic_tests WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (public.diag_manage_all() OR t.created_by = auth.uid()) THEN RAISE EXCEPTION 'الاختبار غير موجود أو لا يحق لك حذفه' USING ERRCODE = '42501'; END IF;
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'يُحذف الاختبار وهو مسودة فقط' USING ERRCODE = '22023'; END IF;
  DELETE FROM public.diagnostic_tests WHERE id = _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_diagnostic_test(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.delete_diagnostic_test(uuid) TO authenticated, service_role;