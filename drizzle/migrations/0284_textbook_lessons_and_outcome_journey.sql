CREATE TABLE public.textbook_books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.learning_outcome_lists(id) ON DELETE RESTRICT,
  grade smallint NOT NULL CHECK (grade BETWEEN 1 AND 6),
  version integer NOT NULL DEFAULT 0,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, grade)
);
GRANT SELECT ON public.textbook_books TO authenticated;
GRANT ALL ON public.textbook_books TO service_role;
ALTER TABLE public.textbook_books ENABLE ROW LEVEL SECURITY;
CREATE POLICY "textbook books read" ON public.textbook_books FOR SELECT TO authenticated
  USING ((SELECT public.is_platform_member()) OR (SELECT public.can_manage_learning_outcomes()));

CREATE TABLE public.textbook_lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.textbook_books(id) ON DELETE RESTRICT,
  unit text NOT NULL DEFAULT '',
  title text NOT NULL CHECK (btrim(title) <> ''),
  sort integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  stopped_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX textbook_lessons_book_idx ON public.textbook_lessons (book_id, sort);
GRANT SELECT ON public.textbook_lessons TO authenticated;
GRANT ALL ON public.textbook_lessons TO service_role;
ALTER TABLE public.textbook_lessons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "textbook lessons read" ON public.textbook_lessons FOR SELECT TO authenticated
  USING ((active AND (SELECT public.is_platform_member())) OR (SELECT public.can_manage_learning_outcomes()));

CREATE TABLE public.learning_outcome_lessons (
  outcome_id uuid NOT NULL REFERENCES public.learning_outcomes(id) ON DELETE RESTRICT,
  lesson_id uuid NOT NULL REFERENCES public.textbook_lessons(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (outcome_id, lesson_id)
);
CREATE INDEX learning_outcome_lessons_lesson_idx ON public.learning_outcome_lessons (lesson_id);
GRANT SELECT ON public.learning_outcome_lessons TO authenticated;
GRANT ALL ON public.learning_outcome_lessons TO service_role;
ALTER TABLE public.learning_outcome_lessons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "outcome lessons read" ON public.learning_outcome_lessons FOR SELECT TO authenticated
  USING ((SELECT public.is_platform_member()) OR (SELECT public.can_manage_learning_outcomes()));

CREATE TABLE public.learning_outcome_grades (
  outcome_id uuid NOT NULL REFERENCES public.learning_outcomes(id) ON DELETE RESTRICT,
  grade smallint NOT NULL CHECK (grade BETWEEN 1 AND 6),
  depth text NOT NULL CHECK (depth IN ('intro', 'expand', 'deepen')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (outcome_id, grade)
);
GRANT SELECT ON public.learning_outcome_grades TO authenticated;
GRANT ALL ON public.learning_outcome_grades TO service_role;
ALTER TABLE public.learning_outcome_grades ENABLE ROW LEVEL SECURITY;
CREATE POLICY "outcome grades read" ON public.learning_outcome_grades FOR SELECT TO authenticated
  USING ((SELECT public.is_platform_member()) OR (SELECT public.can_manage_learning_outcomes()));

-- مرتبط ببيانات سابقة: أي جدول يشير إلى الدرس بمفتاح أجنبي، الآن أو لاحقًا.
CREATE OR REPLACE FUNCTION public.textbook_lesson_in_use(_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; hit boolean;
BEGIN
  FOR c IN SELECT con.conrelid::regclass AS tbl, att.attname AS col
           FROM pg_constraint con JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
           WHERE con.contype = 'f' AND con.confrelid = 'public.textbook_lessons'::regclass AND array_length(con.conkey, 1) = 1 LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1)', c.tbl, c.col) INTO hit USING _id;
    IF hit THEN RETURN true; END IF;
  END LOOP;
  RETURN false;
END $$;
REVOKE EXECUTE ON FUNCTION public.textbook_lesson_in_use(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.textbook_lesson_in_use(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.textbook_lesson_delete_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.textbook_lesson_in_use(OLD.id) THEN
    RAISE EXCEPTION 'الدرس مرتبط ببيانات سابقة؛ يُوقف ولا يُحذف' USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER textbook_lesson_delete_guard BEFORE DELETE ON public.textbook_lessons
  FOR EACH ROW EXECUTE FUNCTION public.textbook_lesson_delete_guard();

CREATE OR REPLACE FUNCTION public.save_textbook_lessons(_list uuid, _grade integer, _expected integer, _items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b record; it record; o record; ids uuid[] := '{}'; keys text[] := '{}'; k text; lid uuid;
  n_add int := 0; n_del int := 0; n_stop int := 0;
BEGIN
  IF NOT public.can_manage_learning_outcomes() THEN RAISE EXCEPTION 'حفظ دروس الكتب للمدير والوكيل فقط' USING ERRCODE = '42501'; END IF;
  IF _grade IS NULL OR _grade NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'الصف غير صحيح' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.learning_outcome_lists WHERE id = _list FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'المادة غير موجودة' USING ERRCODE = 'P0002'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) > 600 THEN
    RAISE EXCEPTION 'قائمة الدروس غير صحيحة أو أكبر من المسموح' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.textbook_books (list_id, grade) VALUES (_list, _grade) ON CONFLICT (list_id, grade) DO NOTHING;
  SELECT * INTO b FROM public.textbook_books WHERE list_id = _list AND grade = _grade FOR UPDATE;
  IF b.version <> coalesce(_expected, 0) THEN RAISE EXCEPTION 'تغيّرت دروس هذا الكتاب من جهاز آخر؛ حدّث الصفحة ثم أعد التعديل' USING ERRCODE = '40001'; END IF;
  SELECT coalesce(array_agg((x->>'id')::uuid), '{}') INTO ids FROM jsonb_array_elements(_items) x WHERE nullif(x->>'id', '') IS NOT NULL;
  IF (SELECT count(*) FROM public.textbook_lessons WHERE book_id = b.id AND id = ANY (ids)) <> cardinality(ids) THEN
    RAISE EXCEPTION 'درس غير موجود في هذا الكتاب أو مكرر' USING ERRCODE = '22023';
  END IF;
  FOR it IN SELECT ord::int AS ord, nullif(x->>'id', '')::uuid AS id,
              regexp_replace(btrim(coalesce(x->>'unit', '')), '\s+', ' ', 'g') AS unit,
              regexp_replace(btrim(coalesce(x->>'title', '')), '\s+', ' ', 'g') AS title
            FROM jsonb_array_elements(_items) WITH ORDINALITY t(x, ord) ORDER BY ord LOOP
    IF it.title = '' THEN RAISE EXCEPTION 'لكل درس عنوان' USING ERRCODE = '22023'; END IF;
    IF length(it.unit) > 200 OR length(it.title) > 300 THEN RAISE EXCEPTION 'عنوان الدرس «%» أطول من المسموح', left(it.title, 40) USING ERRCODE = '22023'; END IF;
    k := lower(it.unit) || '|' || lower(it.title);
    IF k = ANY (keys) THEN RAISE EXCEPTION 'الدرس «%» مكرر في الوحدة نفسها', it.title USING ERRCODE = '22023'; END IF;
    keys := keys || k;
    lid := it.id;
    IF lid IS NULL THEN
      SELECT id INTO lid FROM public.textbook_lessons
        WHERE book_id = b.id AND NOT (id = ANY (ids)) AND lower(unit) = lower(it.unit) AND lower(title) = lower(it.title)
        ORDER BY active DESC, sort LIMIT 1;
      IF lid IS NOT NULL THEN ids := ids || lid; END IF;
    END IF;
    IF lid IS NULL THEN
      INSERT INTO public.textbook_lessons (book_id, unit, title, sort) VALUES (b.id, it.unit, it.title, it.ord) RETURNING id INTO lid;
      ids := ids || lid;
      n_add := n_add + 1;
    ELSE
      UPDATE public.textbook_lessons SET unit = it.unit, title = it.title, sort = it.ord, active = true, stopped_at = NULL, updated_at = now() WHERE id = lid;
    END IF;
  END LOOP;
  FOR o IN SELECT id, active FROM public.textbook_lessons WHERE book_id = b.id AND NOT (id = ANY (ids)) LOOP
    IF public.textbook_lesson_in_use(o.id) THEN
      IF o.active THEN
        UPDATE public.textbook_lessons SET active = false, stopped_at = now(), updated_at = now() WHERE id = o.id;
        n_stop := n_stop + 1;
      END IF;
    ELSE
      DELETE FROM public.textbook_lessons WHERE id = o.id;
      IF o.active THEN n_del := n_del + 1; END IF;
    END IF;
  END LOOP;
  UPDATE public.textbook_books SET version = version + 1, updated_at = now(), updated_by = auth.uid() WHERE id = b.id;
  RETURN jsonb_build_object('added', n_add, 'deleted', n_del, 'stopped', n_stop, 'version', b.version + 1);
END $$;
REVOKE EXECUTE ON FUNCTION public.save_textbook_lessons(uuid, integer, integer, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_textbook_lessons(uuid, integer, integer, jsonb) TO authenticated, service_role;

-- رحلة الناتج: الدروس المرتبطة ومستوى العمق لكل صف تُحفظ معًا؛ الناتج يبقى صفًا واحدًا مهما تعددت الصفوف.
CREATE OR REPLACE FUNCTION public.save_outcome_journey(_outcome uuid, _expected timestamptz, _lessons uuid[], _grades jsonb) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; need int[]; got int[]; stamp timestamptz;
BEGIN
  IF NOT public.can_manage_learning_outcomes() THEN RAISE EXCEPTION 'ربط النواتج بالدروس للمدير والوكيل فقط' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM public.learning_outcomes WHERE id = _outcome FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الناتج غير موجود' USING ERRCODE = 'P0002'; END IF;
  IF NOT o.active THEN RAISE EXCEPTION 'الناتج موقوف ولا يُربط بدروس' USING ERRCODE = '22023'; END IF;
  IF o.updated_at IS DISTINCT FROM _expected THEN RAISE EXCEPTION 'تغيّر هذا الناتج من جهاز آخر؛ حدّث الصفحة ثم أعد الربط' USING ERRCODE = '40001'; END IF;
  _lessons := coalesce(_lessons, '{}');
  IF cardinality(_lessons) > 200 OR (SELECT count(DISTINCT x) FROM unnest(_lessons) x) <> cardinality(_lessons) THEN
    RAISE EXCEPTION 'قائمة الدروس غير صحيحة' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(_lessons) x WHERE NOT EXISTS (
       SELECT 1 FROM public.textbook_lessons l JOIN public.textbook_books b ON b.id = l.book_id
       WHERE l.id = x AND b.list_id = o.list_id
         AND (l.active OR EXISTS (SELECT 1 FROM public.learning_outcome_lessons ol WHERE ol.outcome_id = _outcome AND ol.lesson_id = x)))) THEN
    RAISE EXCEPTION 'درس غير متاح للربط بهذا الناتج' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg(DISTINCT b.grade::int ORDER BY b.grade::int), '{}') INTO need
    FROM public.textbook_lessons l JOIN public.textbook_books b ON b.id = l.book_id WHERE l.id = ANY (_lessons);
  IF _grades IS NULL OR jsonb_typeof(_grades) <> 'array' THEN RAISE EXCEPTION 'مستويات العمق غير صحيحة' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_grades) x
             WHERE coalesce(x->>'grade', '') !~ '^[1-6]$' OR coalesce(x->>'depth', '') NOT IN ('intro', 'expand', 'deepen') OR length(coalesce(x->>'note', '')) > 500) THEN
    RAISE EXCEPTION 'حدد مستوى العمق (تمهيدي أو توسّع أو تعمّق) لكل صف، والوصف لا يتجاوز ٥٠٠ حرف' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg((x->>'grade')::int ORDER BY (x->>'grade')::int), '{}') INTO got FROM jsonb_array_elements(_grades) x;
  IF got <> need THEN RAISE EXCEPTION 'حدد مستوى العمق لكل صف مرتبط بالناتج، ولا شيء لغيره' USING ERRCODE = '22023'; END IF;
  DELETE FROM public.learning_outcome_lessons WHERE outcome_id = _outcome AND NOT (lesson_id = ANY (_lessons));
  INSERT INTO public.learning_outcome_lessons (outcome_id, lesson_id) SELECT _outcome, x FROM unnest(_lessons) x ON CONFLICT DO NOTHING;
  DELETE FROM public.learning_outcome_grades WHERE outcome_id = _outcome AND NOT (grade = ANY (need));
  INSERT INTO public.learning_outcome_grades (outcome_id, grade, depth, note)
    SELECT _outcome, (x->>'grade')::int, x->>'depth', regexp_replace(btrim(coalesce(x->>'note', '')), '\s+', ' ', 'g') FROM jsonb_array_elements(_grades) x
    ON CONFLICT (outcome_id, grade) DO UPDATE SET depth = excluded.depth, note = excluded.note, updated_at = now();
  UPDATE public.learning_outcomes SET updated_at = now() WHERE id = _outcome RETURNING updated_at INTO stamp;
  RETURN stamp;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_outcome_journey(uuid, timestamptz, uuid[], jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_outcome_journey(uuid, timestamptz, uuid[], jsonb) TO authenticated, service_role;