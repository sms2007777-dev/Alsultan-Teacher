-- بنك الأسئلة: كل نسخة من السؤال صف مستقل لا يُعدَّل؛ التعديل ينشئ نسخة جديدة، والاختبارات تحتفظ بنصها وبالنسخة التي أُخذت منها.
ALTER TABLE public.diagnostic_tests
  ADD COLUMN academic_year smallint NOT NULL DEFAULT 1448 CHECK (academic_year BETWEEN 1440 AND 1499),
  ADD COLUMN copied_from uuid REFERENCES public.diagnostic_tests(id) ON DELETE SET NULL;
CREATE INDEX diagnostic_tests_year_idx ON public.diagnostic_tests (academic_year, list_id, grade);
CREATE INDEX diagnostic_tests_copied_idx ON public.diagnostic_tests (copied_from) WHERE copied_from IS NOT NULL;

CREATE OR REPLACE FUNCTION public.diag_my_list_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT s.list_id), '{}') FROM public.diag_my_scopes() s
$$;
REVOKE EXECUTE ON FUNCTION public.diag_my_list_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.diag_my_list_ids() TO authenticated, service_role;

CREATE TABLE public.question_bank (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  root_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  current boolean NOT NULL DEFAULT true,
  list_id uuid NOT NULL REFERENCES public.learning_outcome_lists(id) ON DELETE RESTRICT,
  grade smallint NOT NULL CHECK (grade BETWEEN 1 AND 6),
  text text NOT NULL CHECK (btrim(text) <> ''),
  marks numeric(7,2) NOT NULL CHECK (marks > 0),
  qtype text NOT NULL DEFAULT '' CHECK (qtype IN ('', 'choice', 'truefalse', 'complete', 'short', 'essay', 'match', 'order')),
  owner_id uuid NOT NULL,
  owner_name text NOT NULL DEFAULT '',
  academic_year smallint NOT NULL CHECK (academic_year BETWEEN 1440 AND 1499),
  edited_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (root_id, version)
);
CREATE UNIQUE INDEX question_bank_current_idx ON public.question_bank (root_id) WHERE current;
CREATE INDEX question_bank_scope_idx ON public.question_bank (list_id, grade, created_at DESC) WHERE current;
GRANT SELECT ON public.question_bank TO authenticated;
GRANT ALL ON public.question_bank TO service_role;
ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
-- البنك مشترك لكل معلمي المادة، ومعهم المدير والوكيل ولجنة التحصيل.
CREATE POLICY "question bank read" ON public.question_bank FOR SELECT TO authenticated
  USING ((SELECT public.diag_manage_all()) OR list_id = ANY ((SELECT public.diag_my_list_ids())::uuid[]));

CREATE TABLE public.question_bank_lessons (
  bank_id uuid NOT NULL REFERENCES public.question_bank(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.textbook_lessons(id) ON DELETE RESTRICT,
  PRIMARY KEY (bank_id, lesson_id)
);
CREATE INDEX question_bank_lessons_lesson_idx ON public.question_bank_lessons (lesson_id);
GRANT SELECT ON public.question_bank_lessons TO authenticated;
GRANT ALL ON public.question_bank_lessons TO service_role;
ALTER TABLE public.question_bank_lessons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "question bank lessons read" ON public.question_bank_lessons FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.question_bank b WHERE b.id = bank_id));

CREATE TABLE public.question_bank_outcomes (
  bank_id uuid NOT NULL REFERENCES public.question_bank(id) ON DELETE CASCADE,
  outcome_id uuid NOT NULL REFERENCES public.learning_outcomes(id) ON DELETE RESTRICT,
  prior boolean NOT NULL DEFAULT false,
  PRIMARY KEY (bank_id, outcome_id, prior)
);
CREATE INDEX question_bank_outcomes_outcome_idx ON public.question_bank_outcomes (outcome_id);
GRANT SELECT ON public.question_bank_outcomes TO authenticated;
GRANT ALL ON public.question_bank_outcomes TO service_role;
ALTER TABLE public.question_bank_outcomes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "question bank outcomes read" ON public.question_bank_outcomes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.question_bank b WHERE b.id = bank_id));

ALTER TABLE public.diagnostic_test_questions
  ADD COLUMN qtype text NOT NULL DEFAULT '' CHECK (qtype IN ('', 'choice', 'truefalse', 'complete', 'short', 'essay', 'match', 'order')),
  ADD COLUMN bank_id uuid REFERENCES public.question_bank(id) ON DELETE RESTRICT;
CREATE INDEX diagnostic_test_questions_bank_idx ON public.diagnostic_test_questions (bank_id) WHERE bank_id IS NOT NULL;

-- عند اعتماد الاختبار: كل سؤال يُحفظ في البنك مع مادته وصفه ودروسه ونواتجه. المطابق لسؤال موجود يُربط به دون تكرار،
-- وتعديل سؤال مأخوذ من البنك يصير نسخة جديدة لصاحبه أو للمدير والوكيل، وسؤالًا جديدًا لغيرهم.
CREATE OR REPLACE FUNCTION public.diag_bank_sync(_test uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; q record; b record; has boolean; me uuid := auth.uid(); mgr boolean := public.can_manage_learning_outcomes();
  sig text; nid uuid; v_root uuid; v_ver int; v_owner uuid; v_name text;
BEGIN
  SELECT * INTO t FROM public.diagnostic_tests WHERE id = _test;
  FOR q IN SELECT * FROM public.diagnostic_test_questions WHERE test_id = _test ORDER BY sort, id LOOP
    sig := (SELECT coalesce(string_agg(x.outcome_id::text || CASE WHEN x.prior THEN ':p' ELSE ':c' END, ',' ORDER BY x.outcome_id, x.prior), '') FROM public.diagnostic_question_outcomes x WHERE x.question_id = q.id);
    SELECT k.* INTO b FROM public.question_bank k WHERE k.id = q.bank_id FOR UPDATE;
    has := FOUND;
    IF has AND b.text = q.text AND b.marks = q.marks AND b.qtype = q.qtype AND (SELECT coalesce(string_agg(x.outcome_id::text || CASE WHEN x.prior THEN ':p' ELSE ':c' END, ',' ORDER BY x.outcome_id, x.prior), '') FROM public.question_bank_outcomes x WHERE x.bank_id = b.id) = sig THEN CONTINUE; END IF;
    nid := NULL;
    IF has AND b.current AND (b.owner_id = me OR mgr) THEN
      UPDATE public.question_bank SET current = false WHERE id = b.id;
      v_root := b.root_id; v_ver := b.version + 1; v_owner := b.owner_id; v_name := b.owner_name;
    ELSE
      SELECT k.id INTO nid FROM public.question_bank k
        WHERE k.current AND k.list_id = t.list_id AND k.grade = t.grade AND k.text = q.text AND k.marks = q.marks AND k.qtype = q.qtype AND (SELECT coalesce(string_agg(x.outcome_id::text || CASE WHEN x.prior THEN ':p' ELSE ':c' END, ',' ORDER BY x.outcome_id, x.prior), '') FROM public.question_bank_outcomes x WHERE x.bank_id = k.id) = sig
        ORDER BY k.created_at, k.id LIMIT 1;
      v_root := NULL; v_ver := 1; v_owner := t.created_by;
      v_name := coalesce((SELECT p.display_name FROM public.profiles p WHERE p.user_id = t.created_by LIMIT 1), '');
    END IF;
    IF nid IS NULL THEN
      nid := gen_random_uuid();
      INSERT INTO public.question_bank (id, root_id, version, list_id, grade, text, marks, qtype, owner_id, owner_name, academic_year, edited_by)
        VALUES (nid, coalesce(v_root, nid), v_ver, t.list_id, t.grade, q.text, q.marks, q.qtype, v_owner, v_name, t.academic_year, me);
      INSERT INTO public.question_bank_outcomes (bank_id, outcome_id, prior) SELECT nid, x.outcome_id, x.prior FROM public.diagnostic_question_outcomes x WHERE x.question_id = q.id;
      INSERT INTO public.question_bank_lessons (bank_id, lesson_id) SELECT nid, tl.lesson_id FROM public.diagnostic_test_lessons tl
        WHERE tl.test_id = _test AND EXISTS (SELECT 1 FROM public.learning_outcome_lessons ol JOIN public.diagnostic_question_outcomes x ON x.outcome_id = ol.outcome_id WHERE ol.lesson_id = tl.lesson_id AND x.question_id = q.id);
    END IF;
    UPDATE public.diagnostic_test_questions SET bank_id = nid WHERE id = q.id;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.diag_bank_sync(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.diag_bank_sync(uuid) TO service_role;

-- تعديل سؤال البنك لصاحبه أو المدير والوكيل فقط؛ يُحفظ نسخة جديدة وتبقى النسخة السابقة كما استُخدمت.
CREATE OR REPLACE FUNCTION public.edit_bank_question(_id uuid, _text text, _marks numeric, _qtype text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b record; me uuid := auth.uid(); nid uuid := gen_random_uuid(); v_text text := btrim(coalesce(_text, '')); v_qt text := coalesce(_qtype, '');
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE = '42501'; END IF;
  SELECT * INTO b FROM public.question_bank WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR NOT (b.owner_id = me OR public.can_manage_learning_outcomes()) THEN RAISE EXCEPTION 'يعدّل السؤال صاحبه أو الوكيل فقط' USING ERRCODE = '42501'; END IF;
  IF NOT b.current THEN RAISE EXCEPTION 'عُدّل هذا السؤال من جهاز آخر؛ حدّث الصفحة' USING ERRCODE = '40001'; END IF;
  IF v_text = '' OR length(v_text) > 4000 THEN RAISE EXCEPTION 'اكتب نص السؤال (حتى ٤٠٠٠ حرف)' USING ERRCODE = '22023'; END IF;
  IF _marks IS NULL OR _marks <= 0 OR _marks > 9999.99 OR _marks <> round(_marks, 2) THEN RAISE EXCEPTION 'حدد درجة صحيحة للسؤال' USING ERRCODE = '22023'; END IF;
  IF v_qt NOT IN ('', 'choice', 'truefalse', 'complete', 'short', 'essay', 'match', 'order') THEN RAISE EXCEPTION 'نوع السؤال غير صحيح' USING ERRCODE = '22023'; END IF;
  IF b.text = v_text AND b.marks = _marks AND b.qtype = v_qt THEN RETURN b.id; END IF;
  UPDATE public.question_bank SET current = false WHERE id = b.id;
  INSERT INTO public.question_bank (id, root_id, version, list_id, grade, text, marks, qtype, owner_id, owner_name, academic_year, edited_by)
    VALUES (nid, b.root_id, b.version + 1, b.list_id, b.grade, v_text, _marks, v_qt, b.owner_id, b.owner_name, b.academic_year, me);
  INSERT INTO public.question_bank_outcomes (bank_id, outcome_id, prior) SELECT nid, outcome_id, prior FROM public.question_bank_outcomes WHERE bank_id = b.id;
  INSERT INTO public.question_bank_lessons (bank_id, lesson_id) SELECT nid, lesson_id FROM public.question_bank_lessons WHERE bank_id = b.id;
  RETURN nid;
END $$;
REVOKE EXECUTE ON FUNCTION public.edit_bank_question(uuid, text, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.edit_bank_question(uuid, text, numeric, text) TO authenticated, service_role;

-- عدد أسئلة البنك الحالية لكل ناتج في صف المادة.
CREATE OR REPLACE FUNCTION public.question_bank_outcome_counts(_list uuid, _grade integer) RETURNS TABLE (outcome_id uuid, questions bigint)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT o.outcome_id, count(DISTINCT b.root_id) FROM public.question_bank b JOIN public.question_bank_outcomes o ON o.bank_id = b.id
  WHERE b.current AND b.list_id = _list AND b.grade = _grade AND NOT o.prior GROUP BY o.outcome_id
$$;
REVOKE EXECUTE ON FUNCTION public.question_bank_outcome_counts(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.question_bank_outcome_counts(uuid, integer) TO authenticated, service_role;

-- نسخ اختبار إلى عام دراسي: اختبار جديد مستقل بأسئلته وروابطها، والأصل ونتائجه لا يُمسّان.
CREATE OR REPLACE FUNCTION public.copy_diagnostic_test(_id uuid, _year integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; me uuid := auth.uid(); all_ok boolean := public.diag_manage_all(); v_secs text[]; tid uuid; q record; qid uuid; v_prev boolean;
  n_lost int := 0; n_links int; n_kept int; ok boolean;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE = '42501'; END IF;
  IF _year IS NULL OR _year NOT BETWEEN 1440 AND 1499 THEN RAISE EXCEPTION 'العام الدراسي غير صحيح' USING ERRCODE = '22023'; END IF;
  SELECT * INTO t FROM public.diagnostic_tests WHERE id = _id FOR SHARE;
  IF NOT FOUND OR NOT (all_ok OR t.created_by = me OR (t.status = 'approved' AND _id = ANY (public.diag_my_test_ids()))) THEN
    RAISE EXCEPTION 'الاختبار غير موجود أو لا يظهر لك' USING ERRCODE = 'P0002';
  END IF;
  IF all_ok THEN
    SELECT coalesce(array_agg(s ORDER BY s), '{}') INTO v_secs FROM unnest(t.sections) s
      WHERE EXISTS (SELECT 1 FROM public.classes c WHERE public.diag_grade_no(c.grade) = t.grade AND btrim(c.section) = s);
  ELSE
    SELECT coalesce(array_agg(s ORDER BY s), '{}') INTO v_secs FROM unnest(t.sections) s
      WHERE EXISTS (SELECT 1 FROM public.diag_my_scopes() m WHERE m.list_id = t.list_id AND m.grade = t.grade AND m.section = s);
    IF cardinality(v_secs) = 0 THEN
      SELECT coalesce(array_agg(DISTINCT m.section ORDER BY m.section), '{}') INTO v_secs FROM public.diag_my_scopes() m WHERE m.list_id = t.list_id AND m.grade = t.grade;
    END IF;
  END IF;
  IF cardinality(v_secs) = 0 THEN RAISE EXCEPTION 'لا توجد فصول لهذا الصف في المادة هذا العام' USING ERRCODE = '22023'; END IF;
  v_prev := t.include_previous AND t.kind = 'diagnostic' AND t.grade > 1;
  INSERT INTO public.diagnostic_tests (list_id, grade, sections, kind, occasion, title, include_previous, created_by, academic_year, copied_from)
    VALUES (t.list_id, t.grade, v_secs, t.kind, t.occasion, t.title, v_prev, me, _year, t.id) RETURNING id INTO tid;
  INSERT INTO public.diagnostic_test_lessons (test_id, lesson_id)
    SELECT tid, tl.lesson_id FROM public.diagnostic_test_lessons tl JOIN public.textbook_lessons l ON l.id = tl.lesson_id WHERE tl.test_id = _id AND l.active;
  ok := t.status = 'approved' AND EXISTS (SELECT 1 FROM public.diagnostic_test_lessons WHERE test_id = tid) AND EXISTS (SELECT 1 FROM public.diagnostic_test_questions WHERE test_id = _id);
  FOR q IN SELECT * FROM public.diagnostic_test_questions WHERE test_id = _id ORDER BY sort, id LOOP
    INSERT INTO public.diagnostic_test_questions (test_id, sort, text, marks, qtype, bank_id) VALUES (tid, q.sort, q.text, q.marks, q.qtype, q.bank_id) RETURNING id INTO qid;
    SELECT count(*) INTO n_links FROM public.diagnostic_question_outcomes WHERE question_id = q.id;
    INSERT INTO public.diagnostic_question_outcomes (question_id, outcome_id, prior)
      SELECT qid, x.outcome_id, x.prior FROM public.diagnostic_question_outcomes x JOIN public.learning_outcomes o ON o.id = x.outcome_id
      WHERE x.question_id = q.id AND o.active
        AND EXISTS (SELECT 1 FROM public.learning_outcome_lessons ol JOIN public.diagnostic_test_lessons tl ON tl.lesson_id = ol.lesson_id WHERE tl.test_id = tid AND ol.outcome_id = x.outcome_id)
        AND (NOT x.prior OR (v_prev AND EXISTS (SELECT 1 FROM public.learning_outcome_grades g WHERE g.outcome_id = x.outcome_id AND g.grade = t.grade - 1)));
    GET DIAGNOSTICS n_kept = ROW_COUNT;
    n_lost := n_lost + n_links - n_kept;
    IF n_kept = 0 THEN ok := false; END IF;
  END LOOP;
  IF ok THEN
    UPDATE public.diagnostic_tests SET status = 'approved', approved_by = me, approved_at = now() WHERE id = tid;
    PERFORM public.diag_bank_sync(tid);
  END IF;
  RETURN jsonb_build_object('id', tid, 'status', CASE WHEN ok THEN 'approved' ELSE 'draft' END, 'lost_links', n_lost);
END $$;
REVOKE EXECUTE ON FUNCTION public.copy_diagnostic_test(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.copy_diagnostic_test(uuid, integer) TO authenticated, service_role;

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
      'include_previous', t.include_previous, 'academic_year', t.academic_year, 'status', t.status, 'version', t.version, 'approved_at', t.approved_at, 'can_edit', own),
    'teachers', CASE WHEN own THEN coalesce((SELECT jsonb_agg(DISTINCT te.full_name) FROM public.teacher_assignments a JOIN public.teachers te ON te.id = a.teacher_id
      WHERE public.diag_grade_no(a.grade) = t.grade AND btrim(a.section) = ANY (t.sections)
        AND public.diag_subject_match(a.subject, (SELECT subject FROM public.learning_outcome_lists WHERE id = t.list_id))), '[]'::jsonb) ELSE '[]'::jsonb END,
    'lessons', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'unit', l.unit, 'title', l.title, 'sort', l.sort, 'active', l.active) ORDER BY l.sort, l.id)
      FROM public.diagnostic_test_lessons tl JOIN public.textbook_lessons l ON l.id = tl.lesson_id WHERE tl.test_id = _id), '[]'::jsonb),
    'questions', coalesce((SELECT jsonb_agg(jsonb_build_object('id', q.id, 'text', q.text, 'marks', q.marks, 'qtype', q.qtype, 'bank_id', q.bank_id,
        'outcomes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', qo.outcome_id, 'prior', qo.prior)) FROM public.diagnostic_question_outcomes qo WHERE qo.question_id = q.id), '[]'::jsonb)) ORDER BY q.sort, q.id)
      FROM public.diagnostic_test_questions q WHERE q.test_id = _id), '[]'::jsonb),
    'outcomes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'text', o.text, 'sort', o.sort, 'active', o.active,
        'depth', (SELECT g.depth FROM public.learning_outcome_grades g WHERE g.outcome_id = o.id AND g.grade = t.grade),
        'prior_depth', (SELECT g.depth FROM public.learning_outcome_grades g WHERE g.outcome_id = o.id AND g.grade = t.grade - 1)) ORDER BY o.sort, o.id)
      FROM public.learning_outcomes o WHERE o.id IN (
        SELECT ol.outcome_id FROM public.learning_outcome_lessons ol JOIN public.diagnostic_test_lessons tl ON tl.lesson_id = ol.lesson_id WHERE tl.test_id = _id
        UNION SELECT qo.outcome_id FROM public.diagnostic_question_outcomes qo JOIN public.diagnostic_test_questions q ON q.id = qo.question_id WHERE q.test_id = _id)), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.save_diagnostic_test(_id uuid, _expected integer, _data jsonb, _approve boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; all_ok boolean := public.diag_manage_all(); me uuid := auth.uid();
  v_list uuid; v_grade int; v_kind text; v_occ text; v_title text; v_secs text[]; v_lessons uuid[]; v_prev boolean;
  q record; lk record; qid uuid; tid uuid; n_q int := 0; n_l int; v_text text; v_marks numeric; v_ver int; v_year int; v_qt text; v_bank uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE = '42501'; END IF;
  IF _data IS NULL OR jsonb_typeof(_data) <> 'object' THEN RAISE EXCEPTION 'بيانات الاختبار غير صحيحة' USING ERRCODE = '22023'; END IF;
  IF coalesce(_data->>'list_id', '') !~ '^[0-9a-fA-F-]{36}$' THEN RAISE EXCEPTION 'اختر المادة' USING ERRCODE = '22023'; END IF;
  IF coalesce(_data->>'grade', '') !~ '^[1-6]$' THEN RAISE EXCEPTION 'اختر الصف' USING ERRCODE = '22023'; END IF;
  v_list := (_data->>'list_id')::uuid; v_grade := (_data->>'grade')::int;
  v_kind := coalesce(_data->>'kind', ''); v_occ := coalesce(_data->>'occasion', '');
  v_title := regexp_replace(btrim(coalesce(_data->>'title', '')), '\s+', ' ', 'g');
  IF coalesce(_data->>'academic_year', '1448') !~ '^14[4-9][0-9]$' THEN RAISE EXCEPTION 'العام الدراسي غير صحيح' USING ERRCODE = '22023'; END IF;
  v_year := coalesce(_data->>'academic_year', '1448')::int;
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
    INSERT INTO public.diagnostic_tests (list_id, grade, sections, kind, occasion, title, include_previous, created_by, academic_year)
      VALUES (v_list, v_grade, v_secs, v_kind, v_occ, v_title, v_prev, me, v_year) RETURNING id, version INTO tid, v_ver;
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
    v_qt := coalesce(q.x->>'qtype', '');
    IF v_qt NOT IN ('', 'choice', 'truefalse', 'complete', 'short', 'essay', 'match', 'order') THEN RAISE EXCEPTION 'نوع السؤال % غير صحيح', n_q USING ERRCODE = '22023'; END IF;
    v_bank := NULL;
    IF coalesce(q.x->>'bank_id', '') <> '' THEN
      IF (q.x->>'bank_id') !~ '^[0-9a-fA-F-]{36}$' OR NOT EXISTS (SELECT 1 FROM public.question_bank k WHERE k.id = (q.x->>'bank_id')::uuid AND k.list_id = v_list AND k.grade = v_grade) THEN
        RAISE EXCEPTION 'السؤال % ليس من بنك أسئلة هذه المادة والصف', n_q USING ERRCODE = '22023';
      END IF;
      v_bank := (q.x->>'bank_id')::uuid;
    END IF;
    INSERT INTO public.diagnostic_test_questions (test_id, sort, text, marks, qtype, bank_id) VALUES (tid, q.ord, v_text, v_marks, v_qt, v_bank) RETURNING id INTO qid;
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
    PERFORM public.diag_bank_sync(tid);
  END IF;
  RETURN jsonb_build_object('id', tid, 'version', v_ver, 'status', CASE WHEN _approve THEN 'approved' ELSE 'draft' END);
END $$;
